// Bind the Embree 4 CPU ray kernel already provided by the workstation.
// Only triangle buffers, ray intersections and occlusion queries are needed.
// Declarations mirror the Embree 4 public ABI for a single instance level.
// Vertex and index records are owned by Model for the scene's lifetime.
namespace Rtc {
using Handle=void*;
struct alignas(16) Ray3 {float ox,oy,oz,near,dx,dy,dz,time,far; U mask,id,flags;};
struct alignas(16) Intersection {float nx,ny,nz,u,v; U primitive,geometry,instance[8];};
struct alignas(16) Query {Ray3 ray; Intersection hit;};
extern "C" {
Handle rtcNewDevice(const char*);
Handle rtcNewScene(Handle);
Handle rtcNewGeometry(Handle,U);
void rtcSetGeometryTimeStepCount(Handle,U);
void rtcSetSharedGeometryBuffer(Handle,U,U,U,const void*,size_t,size_t,size_t);
void rtcSetSceneBuildQuality(Handle,U);
void rtcSetGeometryBuildQuality(Handle,U);
U rtcAttachGeometry(Handle,Handle);
void rtcCommitGeometry(Handle);
void rtcCommitScene(Handle);
void rtcReleaseGeometry(Handle);
void rtcReleaseScene(Handle);
void rtcReleaseDevice(Handle);
void rtcIntersect1(Handle,Query*,void*);
void rtcOccluded1(Handle,Ray3*,void*);
void rtcSetDeviceErrorFunction(Handle,void(*)(void*,int,const char*),void*);
}
constexpr U index=0,vertex=1,triangle=0,float3=0x9003,uint3=0x5003;
}
struct Hit {float t=20.f,u=0,v=0; int tri=-1;};
struct PN {V p,n;};
using Motion = vector<PN>;
struct Exposure {
  float seconds=0,blink=0,effort=0,release=0,breath=0,look=0,pedal=0,pad=0;
};
thread_local float shutterTime=.5f;
struct Model {
  struct Binding { U vertex,finger; float weight; };
  struct Bend { float delay,height; };
  vector<Binding> digits;
  array<array<Bend,10>,449> arcs;
  vector<Vert> rest,vertices;
  vector<Motion> buffers;
  vector<Tri> triangles,canonical;
  U offset[2]={};
  vector<pair<U,U>> parts;
  vector<PN> stationary;
  Exposure frame;
  Rtc::Handle scene=nullptr,device=nullptr;
  Model() {
    device=Rtc::rtcNewDevice("threads=4");
    if(!device) throw runtime_error("Embree 4 unavailable");
    Rtc::rtcSetDeviceErrorFunction(device,[](void*,int code,const char* err) {
      cerr<<"Embree "<<code<<": "<<err<<endl; abort();
    },nullptr);
  }
  ~Model() {
    if(scene) Rtc::rtcReleaseScene(scene);
    Rtc::rtcReleaseDevice(device);
  }
  void readArcs(const string& dir) {
    static_assert(sizeof(Binding)==12 && sizeof(Bend)==8 && sizeof(Exposure)==32);
    ifstream in(dir+"/arcs.bin",ios::binary);
    in.exceptions(ios::failbit|ios::badbit);
    U count=0;
    in.read((char*)&count,4);
    if(!count||count>rest.size()) throw runtime_error("Invalid fingertip count");
    digits.resize(count);
    in.read((char*)digits.data(),count*sizeof(Binding));
    for(auto d:digits)
      if(d.vertex>=rest.size() || d.finger>=10 || !(d.weight>=0&&d.weight<=1))
        throw runtime_error("Invalid digit binding");
    in.read((char*)arcs.data(),sizeof(arcs));
    for(const auto& interval:arcs)for(auto bend:interval)
      if(!(fabsf(bend.delay)<=1 && bend.height>=0 && bend.height<.1f))
        throw runtime_error("Invalid finger movement");
  }
  void fingerTravel(Motion& side,const Motion& current,int index,int direction) const {
    if(index<0 || index>=int(arcs.size()))return;
    for(const auto& d:digits){
      const auto bend=arcs[index][d.finger];
      const float shift=bend.delay*direction;
      auto& p=side[d.vertex].p;
      const auto delta=p-current[d.vertex].p;
      p=p+V{-shift*delta.x,-shift*delta.y,shift*delta.z+2*bend.height}*d.weight;
    }
  }
  void load(ifstream& in) {
    U count=0;
    in.read((char*)&count,4);
    if(!count||count>1000000)throw runtime_error("Invalid mesh count");
    for(U i=0;i<count;i++) {
      U id,n,ni,base=rest.size();
      in.read((char*)&id,4); in.read((char*)&n,4); in.read((char*)&ni,4);
      if(id>SPRUCE||n>4000000||ni>12000000||ni%3)throw runtime_error("Mesh range");
      parts.push_back({base,n});rest.resize(base+n);
      in.read((char*)&rest[base],sizeof(Vert)*n);
      vector<U> ix(ni);
      in.read((char*)ix.data(),4*ni);
      for(U j=0;j<ni;j+=3) {
        if(max({ix[j],ix[j+1],ix[j+2]})>=n)throw runtime_error("Mesh index");
        triangles.push_back({base+ix[j],base+ix[j+1],base+ix[j+2],id});
      }
    }
    canonical=triangles;
    vertices=rest;stationary.reserve(rest.size());
    for(const auto& b:rest)stationary.push_back({b.p,b.n});
    buffers.resize(3);
    for(auto& b:buffers)b.resize(rest.size());
    cerr<<parts.size()<<" meshes, "<<rest.size()<<" vertices, "<<triangles.size()<<" triangles"<<endl;
  }
  Exposure readPose(const string& path,Motion& data) const {
    data=stationary;
    ifstream in(path,ios::binary);
    if(!in)throw runtime_error("Missing pose "+path);
    in.exceptions(ios::failbit|ios::badbit);
    Exposure result;
    U count=0;
    in.read((char*)&result,sizeof(result));in.read((char*)&count,4);
    if(count>parts.size())throw runtime_error("Invalid part range");
    for(U i=0;i<count;i++){
      U mesh,n;in.read((char*)&mesh,4);in.read((char*)&n,4);
      if(mesh>=parts.size()||parts[mesh].second!=n)throw runtime_error("Topology mismatch");
      in.read((char*)&data[parts[mesh].first],sizeof(PN)*n);
    }
    return result;
  }
  void prepare(const string& folder,int i,float halfShutter,bool fast) {
    const auto path=[&](int f){
      string key=to_string(clamp(f,0,449));
      return folder+"/"+string(4-key.size(),'0')+key+".bin";
    };
    if(scene)Rtc::rtcReleaseScene(scene);
    scene=Rtc::rtcNewScene(device);
    if(fast) Rtc::rtcSetSceneBuildQuality(scene,0);
    frame=readPose(path(i),buffers[1]);
    const auto& current=buffers[1];
    for(size_t k=0;k<current.size();++k) {
      vertices[k].p=current[k].p;
      vertices[k].n=current[k].n;
    }
    if(halfShutter>0) {
      for(U step:{0U,2U}){
        auto& points=buffers[step];
        readPose(path(i+int(step)-1),points);
        fingerTravel(points,current,step==0?i-1:i,step==0?-1:1);
        for(size_t k=0;k<current.size();++k)
          points[k].p=mix(current[k].p,points[k].p,halfShutter);
      }
    }
    // Most piano parts are stationary, even during a fast passage. Keep the
    // static BVH free of time interpolation and use a second geometry only
    // where a vertex actually moves over the exposure.
    triangles=canonical;
    auto split=triangles.end();
    if(halfShutter>0) {
      vector<uint8_t> moved(current.size());
      for(size_t j=0;j<current.size();j++){
        auto a=buffers[0][j].p-current[j].p,b=buffers[2][j].p-current[j].p;
        moved[j]=dot(a,a)+dot(b,b)>1e-14f;
      }
      split=partition(triangles.begin(),triangles.end(),[&](Tri t){
        return !moved[t.a]&&!moved[t.b]&&!moved[t.c];
      });
    }
    auto add=[&](size_t base,size_t count,bool dynamic){
      if(!count)return;
      auto g=Rtc::rtcNewGeometry(device,Rtc::triangle);
      if(fast)Rtc::rtcSetGeometryBuildQuality(g,0);
      if(dynamic)Rtc::rtcSetGeometryTimeStepCount(g,3);
      for(U step=0;step<(dynamic?3U:1U);++step){
        const auto& a=buffers[dynamic?step:1];
        Rtc::rtcSetSharedGeometryBuffer(g,Rtc::vertex,step,Rtc::float3,a.data(),0,sizeof(PN),a.size());
      }
      Rtc::rtcSetSharedGeometryBuffer(g,Rtc::index,0,Rtc::uint3,triangles.data(),base*sizeof(Tri),sizeof(Tri),count);
      Rtc::rtcCommitGeometry(g);
      const auto id=Rtc::rtcAttachGeometry(scene,g);
      if(id>1)throw runtime_error("Invalid geometry id");
      offset[id]=U(base);
      Rtc::rtcReleaseGeometry(g);
    };
    U start=split-triangles.begin();
    add(0,start,false);
    add(start,triangles.size()-start,true);
    Rtc::rtcCommitScene(scene);
  }
  template<bool any=false>
  bool intersect(Ray ray, Hit& h) const {
    Rtc::Ray3 r{ray.p.x,ray.p.y,ray.p.z,epsilon,ray.d.x,ray.d.y,ray.d.z,shutterTime,h.t,~0u,0,0};
    if constexpr(any) {
      Rtc::rtcOccluded1(scene,&r,nullptr);
      return r.far<0;
    }else{
      Rtc::Query q;
      q.ray=r;q.hit.geometry=~0u;
      Rtc::rtcIntersect1(scene,&q,nullptr);
      if(q.hit.geometry==~0u)return false;
      h={q.ray.far,q.hit.u,q.hit.v,int(q.hit.primitive+offset[q.hit.geometry])};
      return true;
    }
  }
};
