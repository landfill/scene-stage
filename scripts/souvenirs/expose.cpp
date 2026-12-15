// Local triangle renderer for score-locked camera proofs. Metres, Z up, linear RGB.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <iterator>
#include <vector>
#include <omp.h>

namespace {
using namespace std;
using U = uint32_t;
constexpr float pi = 3.14159265359f;
constexpr float epsilon = .000008f;
struct V {
  float x = 0, y = 0, z = 0;
  float operator[](int i) const { return i == 0 ? x : i == 1 ? y : z; }
  V operator+(V b) const { return {x+b.x,y+b.y,z+b.z}; }
  V operator-(V b) const { return {x-b.x,y-b.y,z-b.z}; }
  V operator-() const { return {-x,-y,-z}; }
  V operator*(float s) const { return {x*s,y*s,z*s}; }
  V operator*(V b) const { return {x*b.x,y*b.y,z*b.z}; }
  V operator/(float s) const { return (*this)*(1.f/s); }
  V operator/(V b) const { return {x/b.x,y/b.y,z/b.z}; }
};
constexpr V white{1,1,1};
V mix(V a,V b,float t) { return a+(b-a)*t; }
V min3(V a,V b) { return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)}; }
V max3(V a,V b) { return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)}; }
float dot(V a,V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
V cross(V a,V b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
float length(V a) { return sqrtf(dot(a,a)); }
V unit(V a) { return a/max(length(a),1e-20f); }
float sat(float x) { return clamp(x,0.f,1.f); }
float smooth(float a,float b,float t) { float x=sat((t-a)/(b-a));return x*x*(3-2*x); }
float sq(float x) { return x*x; }
float fifth(float x) { return sq(sq(x))*x; }
float fract(float x) { return x-floorf(x); }
U hash32(U a) {
  a ^= a>>16; a *= 0x7feb352du; a ^= a>>15; a *= 0x846ca68bu; return a^(a>>16);
}
float value(U h) { return (hash32(h)>>8)*0x1.0p-24f; }
// One independently shuffled Hammersley set per pair of light coordinates.
// The per-pixel shift avoids a fixed pattern in soft shadows and reflections.
// Each ray can sample the lamp, the hemisphere and a reflection at most once.
constexpr int maxBounces = 2;
using Strata = array<vector<V>,3*(1+maxBounces)>;
Strata makeStrata(U count) {
  Strata result;
  U salt=20261;
  for(auto& set:result) {
    set.reserve(count);
    for(U k=0;k<count;k++) {
      float u=0, weight=.5f;
      for(U i=k;i;i>>=1,weight*=.5f) if(i&1)u+=weight;
      set.push_back({(k+.5f)/count,u,0.f});
      swap(set[hash32(++salt)%(k+1)],set[k]);
    }
  }
  return result;
}
struct RNG {
  U state;
  const Strata& sets;
  U sample=0, pair=0;
  float next() { state+=0x9e3779b9u;return value(state); }
  V disk() {
    const auto& set=sets[pair++];
    const auto offset=hash32(state);
    const V s=set[(sample+offset%set.size())%set.size()];
    float a=fract(next()+s.x)*2*pi,r=sqrtf(fract(next()+s.y));
    return {cosf(a)*r,sinf(a)*r,0};
  }
  V around(V n,float width) {
    V tangent=unit(cross(n,fabsf(n.z)>.92f ? V{0,1,0}:V{0,0,1}));
    V d=disk();
    return unit(n+(tangent*d.x+cross(n,tangent)*d.y)*width);
  }
};
float noise(float x,float y) {
  int i=floorf(x),j=floorf(y);
  float u=smooth(0,1,fract(x)),v=smooth(0,1,fract(y));
  U a=U(i)*0x1f1f1f1fu+U(j)*0x72fea17bu;
  auto row=[u](U q){return (1-u)*value(q)+u*value(q+0x1f1f1f1fu);};
  return row(a)*(1-v)+row(a+0x72fea17bu)*v;
}
struct Ray { V p,d; };
struct Camera {
  V eye,aim;
  float fov,aperture;
  V front,right,up;
  float focal,scale;
  void calibrate() {
    focal=length(aim-eye);
    front=unit(aim-eye); right=unit(cross(front,{0,0,1}));up=cross(right,front);
    scale=tanf(fov*pi/360.f);
  }
  Ray ray(float x,float y,V disk) const {
    V dir=front+(right*((x-.5f)*32/9)+up*(1-2*y))*scale;
    V p=eye+(right*disk.x+up*disk.y)*aperture;
    return {p,unit(eye+dir*focal-p)};
  }
  V project(V p) const {
    V delta=p-eye;
    float z=dot(front,delta);
    return {.5f+dot(delta,right)*.28125f/(scale*z),.5f-dot(delta,up)*.5f/(scale*z),z};
  }
};
struct Image {
  U width,height;
  vector<uint8_t> pixels;
  float linear[256];
  void load(ifstream& in) {
    in.read((char*)&width,4);in.read((char*)&height,4);
    if (width<2 || height<2 || width>8192 || height>8192)throw runtime_error("Invalid texture size");
    pixels.resize(size_t(width)*height*4);
    in.read((char*)pixels.data(),pixels.size());
    for (int i=0;i<256;++i) {
      float t=i/255.f;
      linear[i]=t<.04045f?t/12.92f:powf((t+.055f)/1.055f,2.4f);
    }
  }
  V get(int x,int y) const {
    auto i=4*(x+y*width);
    return {linear[pixels[i]],linear[pixels[i+1]],linear[pixels[i+2]]};
  }
  V sample(V uv) const {
    float x=clamp(uv.x*width-.5f,0.f,width-1.001f);
    float y=clamp(uv.y*height-.5f,0.f,height-1.001f);
    int i=int(x),j=int(y);
    return mix(mix(get(i,j),get(i+1,j),x-i),mix(get(i,j+1),get(i+1,j+1),x-i),y-j);
  }
};
// Material slots are serialized in the same order by layout.mjs.
enum Surface : U {
  LACQUER, WHITE_KEY, BLACK_KEY, NAIL, SKIN, WOOL, CUFF, BRASS,
  LEATHER, SOLE, SOCK, FELT, FLOOR, FALLBOARD,
  FACE, NECK, COAT, HAIR, FORMAL, IRON, STEEL, COPPER, SPRUCE
};

struct Vert { V p,n,reference; float u,v; };
struct Tri { U a,b,c,id; };
struct Box {
  V lo=white*1e10f,hi=white*(-1e10f);
  void add(V p) { lo=min3(lo,p); hi=max3(hi,p); }
  void add(const Box& b) { lo=min3(lo,b.lo); hi=max3(hi,b.hi); }
  float area() const { V d=hi-lo;return d.x*d.y+d.x*d.z+d.y*d.z; }
  bool intersect(V p,V inv,float t) const {
    V a=(lo-p)*inv,b=(hi-p)*inv,l=min3(a,b),h=max3(a,b);
    return max(max(l.x,l.y),max(epsilon,l.z)) <= min(min(h.x,h.y),min(t,h.z));
  }
};
struct Hit { float t=20.f,u=0,v=0; int tri=-1; };
struct Node {
  Box bounds;
  int left=0,right=0,axis=0;
};
struct Prim { Box box; V center; Tri tri; };
struct Model {
  vector<Vert> vertices;
  vector<Tri> triangles;
  vector<Node> nodes;
  vector<Prim> work;
  void load(ifstream& in) {
    U meshes;
    in.read((char*)&meshes,4);
    if (!meshes || meshes>1000000)throw runtime_error("Invalid mesh count");
    for(U m=0;m<meshes;++m) {
      U id,n,ni,base=vertices.size();
      in.read((char*)&id,4);in.read((char*)&n,4);in.read((char*)&ni,4);
      if (id>SPRUCE || !n || n>4000000 || !ni || ni>12000000 || ni%3)
        throw runtime_error("Invalid mesh");
      vertices.resize(n+base);
      in.read((char*)&vertices[base],n*sizeof(Vert));
      for(U j=0;j<ni;j+=3) {
        U x[3];in.read((char*)&x,12);
        if(max({x[0],x[1],x[2]})>=n)throw runtime_error("Invalid index");
        Tri t{base+x[0],base+x[1],base+x[2],id};
        auto a=vertices[t.a].p,b=vertices[t.b].p,c=vertices[t.c].p;
        if (length(cross(b-a,c-a))<1e-12f) continue;
        Box k;k.add(a);k.add(b);k.add(c);
        work.push_back({k,(k.lo+k.hi)*.5f,t});
      }
    }
    if (work.empty()) throw runtime_error("No non-degenerate triangles in scene");
    nodes.reserve(work.size()*2);
    build(0,int(work.size()),0);
    for(auto &q:work) triangles.push_back(q.tri);
    vector<Prim>().swap(work);
  }
  // Split by surface-area cost. A negative right child encodes the end
  // of the triangle range in a leaf, so traversal only needs an index stack.
  int build(int a,int b,int depth) {
    int root=nodes.size();nodes.emplace_back();
    auto &node=nodes[root];
    Box centers;
    for(int j=a;j<b;++j) {
      node.bounds.add(work[j].box);centers.add(work[j].center);
    }
    node.left=a;node.right=-b;
    if(b-a<=5 || depth>44) return root;
    float best=(b-a)*node.bounds.area(),plane=0;int axis=-1;
    constexpr int B=14;
    for(int k=0;k<3;++k) {
      float w=centers.hi[k]-centers.lo[k];
      if(w<1e-7f) continue;
      Box bins[B],tail[B];int count[B]={};
      for(int j=a;j<b;++j) {
        int q=min(B-1,int(B*(work[j].center[k]-centers.lo[k])/w));
        bins[q].add(work[j].box);count[q]++;
      }
      Box acc;
      for(int i=B-1;i>=0;--i) {acc.add(bins[i]);tail[i]=acc;}
      acc=Box{};int used=0;
      for(int i=0;i<B-1;++i) {
        acc.add(bins[i]);used+=count[i];
        if(used==0 || b-a==used) continue;
        float cost=used*acc.area()+(b-a-used)*tail[i+1].area();
        if(cost<best) {best=cost;axis=k;plane=centers.lo[k]+w*(i+1)/B;}
      }
    }
    if(axis<0)return root;
    auto split=partition(work.begin()+a,work.begin()+b,[=](const Prim& q){return q.center[axis]<plane;});
    int mid=split-work.begin();if(mid==a || mid==b)return root;
    node.axis=axis;
    node.left=build(a,mid,depth+1);node.right=build(mid,b,depth+1);
    return root;
  }

  template<bool any=false>
  bool intersect(Ray ray,Hit& h) const {
    int stack[64],n=1; stack[0]=0;
    V inv=white/ray.d;
    while(n) {
      auto& node=nodes[stack[--n]];
      if(!node.bounds.intersect(ray.p,inv,h.t))continue;
      if(node.right>=0) {
        bool order=ray.d[node.axis]<0;
        stack[n++]=order?node.left:node.right;
        stack[n++]=order?node.right:node.left;
        continue;
      }
      for(int i=node.left;i<-node.right;++i) {
        const Tri& tri=triangles[i];
        V a=vertices[tri.a].p,e=vertices[tri.b].p-a,f=vertices[tri.c].p-a;
        V p=cross(ray.d,f);
        float det=dot(e,p);
        if(fabsf(det)<1e-14f) continue;
        float invD=1.f/det;
        V s=ray.p-a;
        float u=dot(p,s)*invD;
        if(u<0||u>1)continue;
        V q=cross(s,e);
        float v=dot(q,ray.d)*invD;
        if(v<0||u+v>1)continue;
        float time=dot(f,q)*invD;
        if(time<=epsilon || time>=h.t)continue;
        if constexpr(any) return true;
        h={time,u,v,i};
      }
    }
    return h.tri>=0;
  }
};

struct Material { V base; float roughness,specular; };
constexpr Material palette[] = {
 {{.0008,.00076,.00103},.044,.046}, {{.851,.825,.799},.208,.044}, {{.0048,.0037,.004},.156,.046},
 {{.59,.268,.166},.44,.028}, {{.61,.276,.144},.58,.024}, {{.015,.012,.018},.86,.007},
 {{.903,.876,.82},.69,.019}, {{.942,.586,.224},.117,.91}, {{.006,.0047,.005},.24,.046},
 {{.015,.009,.007},.46,.025}, {{.014,.012,.017},.86,.005}, {{.258,.014,.016},.88,.009},
 {{.26,.118,.061},.42,.022}, {{.0018,.00155,.00188},.101,.044},
};

float gaussian(float a) {return expf(-a*a);}
V sky(V w) {
  float up=sat(w.z+.28f);
  V c=mix({.068f,.029f,.015f},{.241f,.153f,.095f},up);
  float x=atan2f(w.y,w.x),z=w.z;
  float window=smooth(.43f,.405f,fabsf(fabsf(x)-pi))*smooth(.56f,.53f,fabsf(z-.29f));
  if (window>0) {
    float bars=smooth(.018f,.037f,fabsf(3.14159f-fabsf(x)))*smooth(.014f,.035f,fabsf(z-.31f));
    c=mix(c,V{.53f,.82f,1.34f},window*bars);
  }
  float lamp=smooth(.32,.29,fabsf(x+1.24f))*smooth(.185,.16,fabsf(z-.82f));
  c=c+V{3.6f,2.94f,2.24f}*lamp;
  float gold=gaussian((z-.446f)*63.f)*smooth(.6,.2,fabsf(x-1.6f));
  return c+V{1.7,.98,.35}*gold;
}

V parquet(V p) {
  float x=(p.x+p.y)*.70710678f, y=(p.y-p.x)*.70710678f;
  float w=.092f;
  float line=floorf(x/w)+floorf(y/w);
  bool cross=fract(line/10)<.5f;
  float s=cross?x:-y,t=cross?y:x;
  float v=fract(t/w),u=fract((s/w+(cross?1:-1)*floorf(t/w))/5);
  float edging=smooth(.0002f,.0012f,min(min(v,1-v),5*min(u,1-u))*w);
  float board=noise(floorf(t/w)+25,floorf((s/w+(cross?1:-1)*floorf(t/w))/5)+20);
  float grain=noise(9*s,229*t+5*noise(8*s,13*t))*.29f+noise(s*2,t*79)*.65f+
      noise(31*s,t*740)*.16f+noise(s*80,t*1910)*.1f;
  return V{.217,.09,.045}*((.21f+grain+.29f*board)*(.24f+.76f*edging));
}
struct Stage {
  Model model;
  Image hands,over,boot,room,portrait,bust,profile,oak,recital;
  Camera lens,handProjector,overProjector,footProjector;
  U width,height,samples;
  static void readCamera(ifstream& in,Camera& c) {
    static_assert(sizeof(V)==12 && sizeof(Vert)==44);
    in.read((char*)&c.eye,12); in.read((char*)&c.aim,12);
    in.read((char*)&c.fov,4); in.read((char*)&c.aperture,4);
    c.calibrate();
  }
  void readLens(ifstream& in) {
    in.read((char*)&width,4);in.read((char*)&height,4);in.read((char*)&samples,4);
    if(width<64 || width>4096 || width%16 || height!=width*9/16 || !samples || samples>4096)
      throw runtime_error("Invalid exposure");
    readCamera(in,lens);
  }
  void read(ifstream& in) {
    for(auto c:{&handProjector,&overProjector,&footProjector})readCamera(in,*c);
    hands.load(in);
    over.load(in);
    boot.load(in);
    room.load(in);
    portrait.load(in);
    bust.load(in);
    profile.load(in);
    oak.load(in);
    recital.load(in);
    model.load(in);
  }
  V towardsLight() const { return unit({.66f,.52f,.61f}); }
  // Reflected extended emitters above the key bed and on the audience side
  // of the hall. Radiance is integrated across the aperture and the microfacet
  // cone, so edge highlights move with the viewpoint and key depression.
  V softboxes(V p,V d) const {
    V c;
    if(d.z>.34f) {
      V q=p+d*((2.31f-p.z)/d.z);
      float x=smooth(2.36f,1.18f,fabsf(q.x));
      float strip=x*gaussian((q.y+.28f)*4.5f);
      float broad=x*gaussian((q.y+.087f)*1.69f);
      float counter=gaussian((q.x+1.01f)*6.9f)*smooth(1.8f,.24f,fabsf(q.y));
      c=V{32.f,29.1f,26.5f}*strip+V{1.4f,1.19f,.84f}*broad
        +V{7.63f,8.18f,9.92f}*counter;
    }
    if(d.x>.24f) {
      V q=p+d*((2.15f-p.x)/d.x);
      float edge=gaussian((q.y-.591f)*53.4f)*smooth(.10f,.42f,q.z);
      float bar=gaussian((q.z-.28f)*25.f)*smooth(1.27f,.61f,fabsf(q.y-.67f));
      c=c+V{1.39f,1.19f,1.02f}*edge+V{1.14f,.88f,.59f}*bar;
    }
    return c;
  }
  V environment(Ray ray) const {
    if (ray.d.y<-.01f && ray.p.y> -1.32f) {
      V p=ray.p+ray.d*((-1.32f-ray.p.y)/ray.d.y);
      if(p.z>=0 && p.z<2.64f && p.x> -2.55f && p.x<4.7f) {
        return room.sample({.72f+.27f*sat((1.204f-p.x)/3.754f),.749f-p.z*.303f,1})*.78f;
      }
    }
    if (ray.d.x<-.10f && ray.p.x> -2.551f) {
      V p=ray.p+ray.d*((-2.55f-ray.p.x)/ray.d.x);
      V uv={.5f+(p.y-1.041f)/6.08f,.732f-p.z/3.42f,1};
      if(uv.y>-.3f && uv.y<.755f) {
        uv.y=fabsf(uv.y);
        if(uv.x<0.f)uv.x=.86f-uv.x*.27f;
        if (uv.x>.999f)uv.x=.739f+fract(uv.x)*.227f;
        return room.sample(uv);
      }
    }
    if(ray.d.x>.18f) {
      V p=ray.p+ray.d*((3.74f-ray.p.x)/ray.d.x);
      if (p.z>.015f && p.z<3.4f) {
        float y=p.y;
        // Reconstruct audience-side lighting from a narrow strip of polished
        // ebony. The reflected ray chooses the position, including on the rim.
        float t=fabsf(2.f*fract(.091f*(y+1.82f))-1.f);
        V strip=recital.sample({.422f+.448f*t,.534f-.048f*clamp(p.z-.69f,-.72f,1.f),1});
        V c=room.sample({.79f+fract(y/4.6f)*.194f,.733f-p.z*.206f,1})*.205f+strip*10.4f;
        auto light=[&](float x,float w,float height,float low,V color) {
          float shape=smooth(w,w*.90f,fabsf(y-x))*smooth(height,height-.02f,p.z)*smooth(low,low+.035f,p.z);
          c=c+color*(.47f*shape);
        };
        light(-2.98,.081,2.56,.3,{1.82,.61,.32});
        light(-2.77,.014,2.56,.14,{3.21,1.26,.98});
        light(-1.43,.152,2.05,.08,{.67,.88,1.2});
        light(-1.28,.017,2.14,.075,{1.83,2.25,3.11});
        light(-.83,.047,2.24,.06,{.57,.71,.94});
        light(.196,.032,2.42,.07,{1.73,1.01,.67});
        light(.258,.009,2.42,.07,{2.42,1.28,.54});
        light(1.014,.091,2.13,.115,{.48,.292,.155});
        light(1.116,.013,2.04,.12,{2.19,1.7,.79});
        light(1.594,.186,2.26,.148,{.29,.335,.37});
        light(1.781,.009,2.26,.148,{3.25,2.89,2.19});
        light(2.991,.066,2.66,.794,{.88,.56,.291});
        light(.464,.019,2.3,.19,{1.52,1.07,.75});
        light(2.68,.022,2.0,.21,{1.92,1.01,.38});
        return c;
      }
    }
    if (ray.d.z<0 && ray.p.z>0) {
      V p=ray.p-ray.d*(ray.p.z/ray.d.z);
      return parquet(p)*.42f;
    }
    return sky(ray.d);
  }
  V radiance(Ray ray,RNG& rng,int depth=0) const {
    Hit h;
    if (depth>0 && ray.p.x<3.74f && ray.d.x>.18f) h.t=(3.74f-ray.p.x)/ray.d.x;
    if(ray.d.y<-.01f && ray.p.y> -1.32f) {
      V wall=ray.p+ray.d*((-1.32f-ray.p.y)/ray.d.y);
      if(wall.x> -2.55f && wall.x<4.7f && wall.z>0) h.t=min(h.t,(-1.32f-ray.p.y)/ray.d.y);
    }
    if(!model.intersect(ray,h)) return environment(ray);
    const auto& tri=model.triangles[h.tri];
    const auto &a=model.vertices[tri.a],&b=model.vertices[tri.b],&c=model.vertices[tri.c];
    V p=ray.p+ray.d*h.t;
    V n=unit(a.n*(1-h.u-h.v)+b.n*h.u+c.n*h.v);
    V normal=unit(cross(b.p-a.p,c.p-a.p));
    if(dot(n,ray.d)>0)n=-n;
    if(dot(normal,ray.d)>0)normal=-normal;
    if(dot(n,normal)<.54f) n=normal;
    U id=tri.id;
    if (id>=FACE && id<=FORMAL) {
      V coords=a.reference*(1-h.u-h.v)+b.reference*h.u+c.reference*h.v;
      if (id==HAIR) {
        if (coords.z<-.5f) return V{.041f,.016f,.009f}+V{.173f,.093f,.055f}*coords.x;
        return V{.009,.005,.004}+V{.118,.084,.062}*(coords.x*(.2f+.8f*coords.y));
      }
      float x=coords.x,y=coords.y;
      float sideWeight=smooth(.56f,.13f,-ray.d.y);
      float u=a.u*(1-h.u-h.v)+b.u*h.u+c.u*h.v, v=a.v*(1-h.u-h.v)+b.v*h.u+c.v*h.v;
      V lateral=profile.sample({u/1122,v/1402,1});
      if(id==FORMAL) {
        V threads=profile.sample({x/1122,y/1402,1});
        float cloth=smooth(.077,.044,threads.x)*smooth(1.53,1.25,threads.x/(threads.y+.001f));
        // Linen visible between the upper edges of the two silk lapels.
        float opening=smooth(346.f,378.f,y)*smooth(518.f,459.f,y)
          *smooth(442.f,478.f,x)*smooth(539.f,514.f,x);
        float linen=smooth(.051f,.215f,threads.z)*smooth(2.f,1.36f,threads.x/(threads.z+.001f));
        cloth=max(cloth,opening*linen);
        float wool=noise(2080*p.x+700*p.z,1986*p.y-1213*p.z);
        // Fade side-light patterns into the weave along the forearm.
        float sleeve=smooth(1.54f,1.81f,coords.z);
        float thread=sinf(9214.f*p.x-13271.f*p.y+8216.f*p.z)*sinf(6610.f*p.x+11558.f*p.y+9081.f*p.z);
        V dye={.013f,.010f,.014f};
        float grazing=fifth(1-sat(-dot(n,ray.d)));
        V fabric=mix(dye,threads,(.89f-.843f*sleeve)*cloth)*
            ((.65f+.39f*sat(dot(n,towardsLight())))*(.89f+.22f*wool));
        fabric=fabric*(1.f+sleeve*(.18f*thread+.29f*(wool-.5f)));
        fabric=fabric+V{.011f,.010f,.014f}*grazing;
        float front=(1-sideWeight)*smooth(1040,910,v);
        if(front<=.001f) return fabric;
        V center=portrait.sample({u/1672,v/941,1});
        V collar=bust.sample({(u+309)/(1.376f*1672),(v+196)/(1.376f*941),1});
        V faceOn=mix(collar,center,smooth(940,886,v)*smooth(0,31,u));
        return mix(fabric,faceOn,front);
      }
      float side=smooth(.44f,.91f,-ray.d.x)*sideWeight;
      if(id==FACE && coords.z< -400) {
        float h=sat((1.294f-p.z)/.20f);
        float sx=534.f-85.f*h+clamp((p.x+.012f)*355.f,-35.f,29.f);
        float sy=106.f+114.f*h+7.f*sinf(63.f*p.y);
        V hair=profile.sample({sx/1122.f,sy/1402.f,1})*.79f;
        V nape=V{.26f,.119f,.063f}*(.48f+.38f*sat(dot(n,towardsLight())));
        V back=mix(hair,nape,smooth(258.f,276.f,v));
        return mix(back,lateral*(.93f+.103f*sat(dot(n,towardsLight()))),side);
      }
      V c1=portrait.sample({x/1672,y/941,1});
      V c2=bust.sample({(x+309)/(1.376f*1672),(y+196)/(1.376f*941),1});
      float weight=smooth(0,41,y)*smooth(940,886,y)*smooth(0,31,x);
      V tint=mix(c2,c1,weight);
      if(id==COAT && x<243 && y>611) {
        float edge=smooth(1.21f,1.62f,tint.x/(tint.z+.0005f));
        tint=mix(tint,V{.017f,.013f,.018f},edge);
      }
      if(id==COAT && y>950) {
        float fade=smooth(952,1094,y);
        tint=mix(tint,V{.015,.012,.017}*(.5f+.45f*sat(dot(n,towardsLight()))),fade);
      }
      if(id==COAT || id==NECK) {
        V rear=id==COAT?V{.017f,.013f,.019f}:V{.22f,.10f,.055f};
        tint=mix(tint,rear,sideWeight);
      }
      tint=mix(tint,lateral,side);
      float specular=powf(sat(dot(unit(towardsLight()-ray.d),n)),43.f);
      float scatter=.93f+.103f*sat(dot(n,towardsLight()));
      return tint*scatter+V{.003f,.0024f,.0021f}*specular;
    }
    constexpr Material soundbox[]={
      {{.535,.262,.086},.326,.28},{{.376,.375,.368},.202,.67},
      {{.515,.204,.093},.238,.55},{{.366,.168,.060},.64,.033}
    };
    static_assert(size(palette)==FACE && size(soundbox)==SPRUCE-IRON+1);
    Material mat=id>=IRON?soundbox[id-IRON]:palette[id];
    V origin=p+normal*(epsilon*2);
    float facing=sat(-dot(n,ray.d));
    V next=ray.d+n*(2*facing);
    V light=unit((id==FLOOR ? V{1.46f,-1.12f,2.66f} : V{.385f,.081f,1.65f})-p);
    V key=rng.around(light,id==FLOOR?.112f:.336f);
    float cosine=sat(dot(n,key));
    float visibility=1;
    if(cosine>0) {
      Hit shadow;shadow.t=id==FLOOR ? 3.1f : 1.77f;
      if(model.intersect<true>({origin,key},shadow))visibility=0;
    }
    float occlusion=1;
    V bounceTint;
    if(depth<1 || id==SKIN || id==NAIL) {
      V d=rng.disk();
      V right=unit(cross(n,fabsf(n.z)>.96f?V{1,0,0}:V{0,0,1}));
      V hemi=right*d.x+cross(n,right)*d.y+n*sqrtf(max(0.f,1-dot(d,d)));
      Hit nearby;nearby.t=(id==FLOOR)?.94f:.108f;
      if(model.intersect({origin,hemi},nearby)) {
        occlusion=1-.97f*expf(-nearby.t/(id==FLOOR?.472f:.036f));
        const U other=model.triangles[nearby.tri].id;
        if (other==SKIN||other==NAIL) bounceTint=V{.161,.061,.033}*(1-occlusion);
      }
    }
    V bounce=mix({.316,.208,.154},{.33,.299,.292},sat(n.z*.8f+.32f));
    V illumination=bounce*(.075f+.925f*occlusion)+V{.721,.614,.509}*(cosine*visibility)
      +V{.057,.09,.142}*(sat(dot(n,unit(V{-1,.3f,.52f})))*occlusion);
    if(id==FLOOR) {
      const auto repeat=[](float x){return fabsf(2.f*fract(.5f*x)-1.f);};
      V planks=oak.sample({repeat(p.y*.523f+.325f),repeat(p.x*.523f+.42f),1});
      mat.base=planks*V{.978f,1.29f,1.81f}*(.95f+.13f*noise(1620*p.x,1223*p.y));
      illumination=illumination*(.114f+1.13f*occlusion)*(.46f+.54f*visibility);
      float window=gaussian((p.y-.44f)*1.26f)*gaussian((p.x+.021f)*.92f);
      illumination=illumination+V{.039f,.248f,.98f}*(window*occlusion);
      mat.roughness=.202f+.072f*noise(103*p.x,775*p.y);
    }
    V diffuse=mat.base*(illumination+bounceTint);
    if(id==SKIN || id==NAIL || id==CUFF || id==WOOL || id==LEATHER || id==SOCK) {
      V surface=a.reference*(1-h.u-h.v)+b.reference*h.u+c.reference*h.v;
      // Fixed projectors follow the material coordinates of the bind pose.
      // A switch in the shooting camera must not switch the actor's skin.
      bool foot=p.z<.28f;
      V uv=id==LEATHER && foot ? surface : (foot?footProjector:handProjector).project(surface);
      V ink=(foot?boot:hands).sample(uv);
      float edge=min(min(uv.x,1-uv.x),min(uv.y,1-uv.y));
      float keep=uv.z>.005f?smooth(0,.018f,edge):0;
      float grain=noise(p.x*2122+p.z*135,p.y*2279+p.z*1744)-.5f;
      if(id==SKIN || id==NAIL) {
        if (id==NAIL) {
          // A pale lunula, the slightly translucent free edge and longitudinal ridges.
          float s=a.u*(1-h.u-h.v)+b.u*h.u+c.u*h.v;
          float t=a.v*(1-h.u-h.v)+b.v*h.u+c.v*h.v;
          float moon=smooth(.21f,.076f,t+.21f*s*s);
          float rim=smooth(.89f,.962f,t+.031f*s*s);
          float ridge=noise(38.f*s,3.7f*t);
          keep=0;
          mat.base=mix({.497f,.216f,.159f},{.647f,.349f,.286f},.54f*moon+.318f*ridge);
          mat.base=mix(mat.base,{.787f,.579f,.462f},rim*.687f);
          mat.roughness=.39f;
          mat.specular=.037f;
        }
        // Reject grazing projections and warm shadows on the white keys.
        auto available=[&](V color,const Camera& projector) {
          float incidence=sat(dot(n,unit(projector.eye-p)));
          float chroma=(color.x-color.y)/(color.x+.01f);
          return smooth(.035f,.318f,incidence)*smooth(.309f,.392f,chroma)
            *smooth(.072f,.181f,color.x)*smooth(.016f,.053f,color.y)*smooth(.62f,.46f,color.y)
            *smooth(.28f,.49f,(color.x-color.z)/(color.x+.01f));
        };
        keep*=available(ink,handProjector);
        // Remove baked shadows of the white key in the thumb web. The top
        // of the hand can borrow colour from above, the sides of the finger
        // take their light from the surface normal and local occlusion.
        float dorsal=smooth(.341f,.81f,n.z);
        float confidence=smooth(.413f,.611f,ink.x)*smooth(.368f,.469f,(ink.x-ink.y)/(.01f+ink.x));
        keep*=1.f-dorsal*(1.f-confidence);
        V high=overProjector.project(surface);
        if(high.z>.01f && id==SKIN && high.x>0 && high.x<1 && high.y>0 && high.y<1) {
          V extra=over.sample(high);
          float valid=available(extra,overProjector)*(1-.963f*keep);
          // In a fold, prefer the local diffuse albedo over the dark side
          // of a different finger that can occlude the overhead projector.
          valid*=smooth(.117f,.286f,extra.x)*smooth(.01f,.52f,n.z);
          ink=mix(ink,extra,valid/max(.0001f,keep+valid));
          keep=sat(keep+.90f*valid);
        }
        float pores=grain*.104f+.028f*(noise(865*p.x+712*p.z,857*p.y)-.5f);
        V blood=V{.047,.009,.0021}*(1-occlusion);
        V base=mat.base*(.163f+.857f*illumination.y)+blood;
        diffuse=mix(base,ink*(.603f+.425f*illumination.y),keep*.99f)*(1+pores*1.43f);
        diffuse=diffuse*(.703f+.297f*occlusion);
        // Warm blood in the compressed pad, neutral diffuse on the metacarpals.
        float pad=smooth(.755f,.733f,p.z);
        diffuse=diffuse*V{1.018f,.946f,.948f}+V{.023f,.0007f,.0003f}*pad;
        float rim=gaussian((facing-.37f)*4.8f)*cosine*visibility;
        diffuse=diffuse+V{.049f,.038f,.029f}*(rim*(.68f+.6f*grain));
      } else if(id==WOOL || id==SOCK) {
        keep*=smooth(.052,.017,ink.y)*smooth(1.70f,1.32f,ink.x/(ink.y+.0012f));
        if(id==WOOL && a.u>0) {
          float x=a.u*(1-h.u-h.v)+b.u*h.u+c.u*h.v;
          float y=a.v*(1-h.u-h.v)+b.v*h.u+c.v*h.v;
          V wool=profile.sample({x/1122.f,y/1402.f,1});
          float mask=smooth(.08f,.031f,wool.x)*smooth(1.7f,1.26f,wool.x/(.002f+wool.z));
          ink=mix(V{.015f,.012f,.016f},wool,mask);
          keep=.95f;
        }
        diffuse=mix(diffuse,ink,keep*.74f)*(1+.247f*grain);
        diffuse=diffuse+V{.008,.006,.008}*fifth(1-facing);
      } else if(id==LEATHER) {
        keep*=smooth(.39,.14,ink.y);
        diffuse=mix(diffuse,ink,keep*.91f)*(1+.14f*grain);
        mat.specular=.018f;
        mat.roughness=.311f;
      } else {
        keep*=smooth(.45,.81,ink.y);
        diffuse=mix(diffuse,ink,keep*.64f)*(1+.074f*grain);
      }
    }
    if(id==WHITE_KEY || id==BLACK_KEY) {
      float stripe=noise(2550*p.x,125*p.y+949*p.z);
      mat.roughness+=(stripe-.5f)*.08f;
      diffuse=diffuse*(1+.024f*(stripe-.5f));
      if(id==WHITE_KEY) {
        float top=smooth(.03f,.98f,n.z);
        float edgeLight=1.f-.14f*smooth(.027f,.158f,p.y);
        diffuse=diffuse*(1.398f-.116f*top)*V{1.015f,.997f,.953f}*edgeLight;
        float patch=noise(p.x*37.f,p.y*4.f+p.z*7.f);
        diffuse=diffuse*(.973f+.043f*patch);
      }
    }
    if(id==BRASS)diffuse=diffuse*.22f;
    if(id==IRON) {
      float texture=noise(p.x*804,p.y*775);
      diffuse=diffuse*(.64f+.53f*texture);
      mat.roughness+=.10f*(texture-.5f);
    }
    if(id==SPRUCE)diffuse=diffuse*(.69f+.29f*noise(376*p.x-48*p.y,p.y*9));
    if(id==STEEL || id==COPPER)diffuse=diffuse*(.29f+.21f*occlusion);
    if(id==LEATHER && p.z>.28f) {
      float x=.132f+.101f*sat((p.y+.695f)/.388f);
      float y=.767f-.065f*sat((p.z-.352f)/.117f);
      float fine=noise(2674*p.y+342*p.x,2776*p.z-736*p.x);
      V hide=recital.sample({x,y,1});
      float mask=smooth(.122f,.049f,hide.x)*smooth(1.72f,1.21f,hide.x/(hide.z+.001f));
      diffuse=mix(mat.base,hide,mask*.82f)*(.47f+.74f*illumination.z)*(.81f+.41f*fine);
      mat.roughness=.226f;
      mat.specular=.035f;
    }
    float spec=mat.specular+(1-mat.specular)*fifth(1-facing);
    V r;
    V outgoing=rng.around(next,mat.roughness*mat.roughness*1.52f);
    if(depth<maxBounces && mat.roughness<.38f && dot(outgoing,normal)>.001f) {
      r=radiance({origin,outgoing},rng,depth+1);
    } else {
      float highlight=powf(sat(dot(light,next)),3.f/sq(mat.roughness));
      r=sky(outgoing)*.34f+V{2.54f,2.04f,1.69f}*(highlight*visibility);
      if(id==WOOL || id==SOCK || id==FELT) spec*=.24f;
    }
    if(id==BLACK_KEY || id==WHITE_KEY || id==LACQUER || id==BRASS || id==FALLBOARD) {
      V direct=softboxes(p,outgoing);
      if(id==BLACK_KEY) {
        // Small soft lights leave individual points on the rolled front edge.
        direct=direct*.094f;
        if(outgoing.z>.22f) {
          V q=p+outgoing*((1.64f-p.z)/outgoing.z);
          auto spot=[&](float x,float y,float w) {
            return expf(-(sq(q.x-x)+sq(q.y-y))/(w*w));
          };
          float warm=spot(.536f,-.078f,.177f)+spot(-.129f,-.711f,.142f)
            +spot(-.057f,.065f,.107f)+spot(.199f,.288f,.108f)
            +spot(-.782f,-.194f,.136f)+spot(-.395f,.059f,.105f)+spot(-.231f,.517f,.134f);
          float cool=spot(-.82f,.352f,.117f)+spot(.045f,.237f,.051f);
          direct=direct+V{61.8f,55.4f,48.7f}*warm+V{14.6f,16.7f,18.3f}*cool;
        }
      }
      if (direct.x>.0005f && dot(outgoing,normal)>.001f) {
        Hit block;block.t=.38f;
        if(!model.intersect<true>({origin,outgoing},block))r=r+direct;
      }
    }
    if(id==STEEL || id==COPPER) {
      float shine=gaussian((outgoing.z-.55f)*19.f)*visibility;
      float silk=gaussian((outgoing.y+.13f)*4.1f)*smooth(.19f,.52f,outgoing.z);
      r=r+V{.731f,.621f,.49f}*(.167f+1.29f*silk);
      r=(r+V{.82f,.87f,.94f}*(.038f+shine*.49f))*(id==COPPER?V{.95f,.52f,.21f}:white);
    }
    if(id==BRASS) {
      float grain=noise(430*p.x+73*p.y,4047*p.z);
      V c=V{.093,.082,.064}*(.11f+.67f*occlusion);
      float rim=gaussian((outgoing.z-.237f)*17.9f)*sat(outgoing.x*2.4f);
      float glow=.003f+.061f*sat(n.z+.18f);
      r=(r*.71f+c*.43f+V{1.0,.94,.91}*(glow+1.81f*rim))*mat.base*(.97f+.061f*grain);
    }
    if(id==FALLBOARD) {
      float polish=noise(130.f*p.x,p.z*534.f);
      float dust=noise(2798.f*p.x,2260.f*p.z);
      diffuse=diffuse+V{.059f,.04f,.034f}*smooth(.92f,.993f,dust);
      spec=(.045f+.724f*fifth(1-facing))*(.86f+.28f*polish);
    }
    if(id==BLACK_KEY) {
      // Broad white-key bounce at the sides of satin sharps.
      float side=smooth(.15f,.83f,fabsf(n.x));
      float glint=gaussian((outgoing.z-.28f)*8.4f)*side;
      r=r+V{.32f,.297f,.275f}*(glint*occlusion);
      float lip=gaussian((outgoing.x-.673f)*9.6f)*gaussian((outgoing.z+.392f)*6.3f);
      float rim=gaussian((outgoing.x+.904f)*13.1f)*gaussian((outgoing.z+.317f)*10.7f);
      float wear=noise(553*p.x+49*p.z,647*p.y);
      r=r+V{.977f,.853f,.811f}*((lip+.69f*rim)*(.62f+.57f*wear));
      // The edge of a satin sharp picks up the long overhead strip and side fill.
      float upper=gaussian((outgoing.z-.841f)*17.3f)*gaussian((outgoing.x+.147f)*7.3f);
      float kick=gaussian((outgoing.x-.31f)*16.f)*gaussian((outgoing.z-.735f)*6.17f);
      float down=gaussian((outgoing.z+.199f)*6.6f)*smooth(.53f,.81f,-outgoing.y);
      r=r+V{3.91f,3.37f,3.23f}*upper+V{6.34f,6.57f,7.12f}*kick+
          V{.216f,.164f,.13f}*down;
      spec=.057f+.73f*fifth(1-facing);
    }
    if(id==FLOOR)spec=(.052f+.42f*fifth(1-facing))*(.17f+.83f*occlusion);
    if(id==LACQUER) {
      spec=.051f+.78f*fifth(1-facing);
      if(p.z>.95f && n.z<-.65f)spec*=.79f;
    }
    if(id==WOOL && p.z>.95f)spec*=.21f;
    if(id==LEATHER)spec=min(spec,.087f);
    if(id==SOLE)spec=min(spec,.063f);
    if(id==SKIN||id==NAIL)spec=min(spec,.089f);
    return diffuse*(1-spec)+r*spec;
  }

  void render(ofstream& out) const {
    vector<uint8_t> rgba(size_t(width)*height*4);
    const auto strata=makeStrata(samples);
    #pragma omp parallel for schedule(dynamic,2)
    for(int y=0;y<int(height);++y) {
      for(U x=0;x<width;++x) {
        U index=U(y)*width+x;
        RNG rng{hash32(index+19),strata};
        V total;
        float ox=rng.next(),oy=rng.next(),az=rng.next(),rad=rng.next();
        for(U k=0;k<samples;++k) {
          float dx=fract(ox+k*.7548776662f),dy=fract(oy+k*.569840291f);
          float angle=2*pi*fract(az+k*.61803398875f);
          float apertureRadius=sqrtf((k+rad)/samples);
          V disk={apertureRadius*cosf(angle),apertureRadius*sinf(angle),0};
          Ray ray=lens.ray((x+dx)/width,(y+dy)/height,disk);
          RNG paths{rng.state,strata,k};
          total=total+min3(radiance(ray,paths),white*12);
        }
        V color=total/float(samples);
        float grain=(rng.next()+rng.next()-1)*.005f;
        for(int i=0;i<3;++i) {
          float s=max(0.f,color[i]);
          if(s>.76f)s=1-.24f*expf((.76f-s)/.24f);
          float t=s<.0031308f?12.92f*s:1.055f*powf(s,1.f/2.4f)-.055f;
          rgba[index*4+i]=uint8_t(sat(t+grain)*255+.5f);
        }
        rgba[index*4+3]=255;
      }
    }
    out.write((char*)rgba.data(),rgba.size());
  }
};
} // namespace

int main(int argc,char** argv) {
  if(argc!=3)return 2;
  try {
    ifstream input(argv[1],ios::binary);
    input.exceptions(ios::failbit|ios::badbit);
    Stage stage;
    stage.read(input);
    U count;input.read((char*)&count,4);
    if(!count||count>16)throw runtime_error("Expected 1 to 16 still exposures");
    cerr << stage.model.triangles.size() << " triangles" << endl;
    for(U i=0;i<count;++i) {
      stage.readLens(input);
      ofstream output(string(argv[2])+"/"+to_string(i)+".rgba",ios::binary);
      output.exceptions(ios::failbit|ios::badbit);
      auto start=omp_get_wtime();
      stage.render(output);
      output.close();
      cout << i << " " << omp_get_wtime()-start << endl;
    }
  } catch (const exception& e) {
    cerr << "Frame failed: " << e.what() << endl;
    return 1;
  }
}
