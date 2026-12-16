// Spatial reconstruction only. No image is borrowed from a neighbouring
// video frame, so a fast hammer or fingertip cannot leave a temporal trail.
#include <algorithm>
#include <cmath>
#include <array>
#include <cstdio>
#include <cstdint>
#include <iostream>
#include <fstream>
#include <stdexcept>
#include <string>
#include <vector>
#include <omp.h>
namespace {
using namespace std;
struct RGB {
  float r=0,g=0,b=0;
  RGB operator+(RGB v) const{return {r+v.r,g+v.g,b+v.b};}
  RGB operator-(RGB v) const{return {r-v.r,g-v.g,b-v.b};}
  RGB operator*(float a) const{return {r*a,g*a,b*a};}
  float y() const{return .24f*r+.66f*g+.10f*b;}
};
using Tile=vector<RGB>;
float square(float x){return x*x;}
float distance(RGB a,RGB b){auto e=a-b;return .29f*square(e.r)+.56f*square(e.g)+.15f*square(e.b);}
float sat(float x){return max(0.f,min(1.f,x));}
float fade(float x){x=sat(x);return x*x*(3-2*x);}
RGB mix(RGB a,RGB b,float u){return a+(b-a)*u;}
uint32_t scramble(uint32_t x){x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu;return x^(x>>16);}
int w,h;
int pos(int x,int y){return min(h-1,max(0,y))*w+min(w-1,max(0,x));}
void blur(Tile& colors,Tile& temp,int k) {
  const float value=1.f/(k*2+1);
  #pragma omp parallel for
  for(int y=0;y<h;y++){
    RGB rolling;
    for(int i=-k;i<=k;i++)rolling=rolling+colors[pos(i,y)];
    for(int x=0;x<w;x++) {
      temp[y*w+x]=rolling*value;
      rolling=rolling+colors[pos(x+k+1,y)]-colors[pos(x-k,y)];
    }
  }
  #pragma omp parallel for
  for(int x=0;x<w;x++){
    RGB rolling;
    for(int i=-k;i<=k;i++)rolling=rolling+temp[pos(x,i)];
    for(int y=0;y<h;y++){
      colors[y*w+x]=rolling*value;
      rolling=rolling+temp[pos(x,y+k+1)]-temp[pos(x,y-k)];
    }
  }
}
void finish(vector<uint8_t>& rgba,bool proof,int frame){
  int n=w*h;
  Tile original(n),clipped(n),proxy(n),smooth(n),glow(n),temp(n);
  vector<float> variance(n);
  for(int i=0;i<n;i++){
    original[i]=RGB{float(rgba[4*i]),float(rgba[4*i+1]),float(rgba[4*i+2])};
    variance[i]=proof?18.f:float(rgba[4*i+3])*.25f;
  }
  // Isolated, extremely bright reflection rays should not become sparks on
  // the black lacquer. Preserve long thin glints that have adjacent support.
  #pragma omp parallel for
  for(int y=0;y<h;++y) for(int x=0;x<w;++x) {
    const int i=y*w+x;
    RGB center=original[i];
    float lo=256,lo2=256,hi=-1,hi2=-1;
    RGB mean;
    for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
      if(!dx&&!dy)continue;
      auto q=original[pos(x+dx,y+dy)];mean=mean+q;
      const float l=q.y();
      if(l<lo){lo2=lo;lo=l;}else if(l<lo2)lo2=l;
      if(l>hi){hi2=hi;hi=l;}else if(l>hi2)hi2=l;
    }
    const float k=center.y();
    // A small preliminary group of rays can occasionally agree by chance
    // on an unoccluded light, reporting *low* variance. Test spatial support
    // as well, so those pixels cannot flicker across the ivory or the cuffs.
    const float single=fade((max(k-hi,lo-k)-3.f)/6.f);
    const float pair=fade((max(k-hi2,lo2-k)-3.5f)/6.f)*fade((14.f-hi2+lo2)/9.f);
    const float isolated=max(single,pair);
    const float threshold=proof?7.5f:5.f-3.5f*isolated;
    const float high=.35f*hi+.65f*hi2+threshold;
    const float low=.35f*lo+.65f*lo2-threshold;
    const float amount=max(max(0.f,k-high),max(0.f,low-k));
    const float strength=proof?1.f:max(isolated,fade((variance[i]-1.4f)/6.f));
    const float lim=sat(amount/max(1.f,abs(k-mean.y()*.125f)));
    const float unsupported=proof?0.f:max(pair,isolated*fade((15.f-hi+lo)/8.f));
    clipped[i]=mix(center,mean*.125f,max(unsupported,lim*strength));
  }
  proxy=clipped;
  blur(proxy,temp,1);
  #pragma omp parallel for schedule(static)
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){
    const int i=w*y+x;
    const auto c=clipped[i],p=proxy[i];
    float factor=proof?.91f:fade((variance[i]-.3f)/3.85f);
    // Portrait surfaces have high frequency detail but little indirect
    // light variance. Use a small spatial kernel only for the workprint.
    const float u=float(x)/w, v=float(y)/h;
    if(proof && frame>=207 && frame<296) {
      float freq=fade(1.62f-square((u-.417f)/.208f)-square((v-.473f)/.463f));
      factor*=1.f-.93f*freq;
    }else if(proof && frame<50) {
      float freq=fade(1.79f-square((u-.355f)/.127f)-square((v-.345f)/.252f));
      factor*=1.f-.92f*freq;
    }
    int radius=proof?2:variance[i]>3.5f?3:1;
    RGB sum;float weights=0;
    if(factor>.002f) {
      for(int dy=-radius;dy<=radius;dy++)for(int dx=-radius;dx<=radius;dx++){
        const int j=pos(x+dx,y+dy);
        float sigma=proof?19.f:min(22.f,2.3f+.98f*(variance[i]+variance[j]));
        float dist=.17f*float(dx*dx+dy*dy)+
          (.30f*distance(c,clipped[j])+.85f*distance(p,proxy[j]))/square(sigma);
        float weight=1.f/square(1.f+.60f*dist);
        if(proof && !dx && !dy)weight=.62f;
        sum=sum+clipped[j]*weight;
        weights+=weight;
      }
      sum=sum*(1.f/max(.0001f,weights));
    }
    auto result=mix(c,sum,factor);
    smooth[i]=result;
    float shine=fade((result.y()-124.f)/104.f);
    glow[i]=result*(shine*shine);
  }
  const int radius=max(2,int(w*.0039f));
  blur(glow,temp,radius);blur(glow,temp,2*radius);blur(glow,temp,radius);
  const float inverseW=1.f/w,inverseH=1.f/h;
  #pragma omp parallel for
  for(int y=0;y<h;++y)for(int x=0;x<w;++x) {
    const int i=w*y+x;
    float u=(x+.5f)*inverseW-.5f,v=(y+.5f)*inverseH-.5f;
    const float r=4*square(u)+1.27f*square(v);
    const float falloff=1.f-.065f*r;
    RGB c=smooth[i];
    // Subtle optical diffusion around the window and polished key edges.
    RGB g=glow[i],near=smooth[pos(x-1,y)]+smooth[pos(x+1,y)]+smooth[pos(x,y-1)]+smooth[pos(x,y+1)];
    c=c+(near*.25f-c)*(proof?.06f:.12f);
    c=c+g*(.041f- .029f*fade((c.y()-125.f)/96.f));
    float shadow=1.f-fade(c.y()/85.f);
    c=c*falloff;
    c={c.r*.998f+shadow*1.8f,c.g*1.005f+shadow*2.8f,c.b*1.014f+shadow*4.8f};
    // Film grain changes with time and remains below one code value RMS.
    uint32_t seed=uint32_t(i)+uint32_t(frame)*0xa5b35705u;
    float grain=((scramble(seed)>>8)+(scramble(seed^0xad456cau)>>8))*(1.f/16777216.f)-1.f;
    auto cv=[&](float a){return (uint8_t)clamp(a+.5f+grain*.97f,0.f,255.f);};
    rgba[4*i]=cv(c.r);rgba[4*i+1]=cv(c.g);rgba[4*i+2]=cv(c.b);rgba[4*i+3]=255;
  }
}
} // namespace

int main(int argc,char** argv) {
  if(argc!=6) return 2;
  try{
    const string dir=argv[1];w=stoi(argv[2]);h=w*9/16;
    int first=stoi(argv[3]),last=stoi(argv[4]);bool proof=string(argv[5])=="proof";
    if(first<0||last<first||last>449||w%16||w<64||w>4096)throw runtime_error("Bad selection");
    vector<uint8_t> rgba(w*h*4);
    for(int i=first;i<=last;i++){
      auto key=to_string(i);
      string filename=dir+"/"+string(4-key.size(),'0')+key+".rgba";
      ifstream in(filename,ios::binary|ios::ate);
      if(!in||size_t(in.tellg())!=rgba.size())throw runtime_error("Bad frame: "+filename);
      in.seekg(0);
      if(!in.read((char*)rgba.data(),rgba.size()))throw runtime_error("Frame read: "+filename);
      finish(rgba,proof,i);
      if(fwrite(rgba.data(),1,rgba.size(),stdout)!=rgba.size())throw runtime_error("Cannot write frame");
    }
  }catch(exception& e){cerr<<e.what()<<endl;return 1;}
}
