// The same lens and BRDF as the still exposures. The shutter additionally
// integrates the moving triangles and a short portion of the camera track.
#include "motion-stage.h"

int main(int argc,char** argv){
  if(argc!=8){cerr<<"film sequence cameras output width samples shutterDegrees indexes"<<endl;return 2;}
  try {
    const string folder=argv[1],out=argv[3];
    ifstream stagefile(folder+"/stage.bin",ios::binary);
    stagefile.exceptions(ios::failbit|ios::badbit);
    Stage stage;
    stage.read(stagefile);
    stagefile.close();
    ifstream cameras(argv[2],ios::binary);
    cameras.exceptions(ios::failbit|ios::badbit);
    U w=stoul(argv[4]),samples=stoul(argv[5]);
    float shutter=stof(argv[6])/720.f;
    if(w<64||w>4096||w%16||samples<1||samples>4096||shutter<0||shutter>.5f)throw runtime_error("Invalid film settings");
    if(shutter>0)stage.model.readArcs(folder);
    string arg=argv[7];
    vector<int> jobs;
    for(size_t at=0;at<arg.size();){
      size_t end=arg.find(',',at);
      auto range=arg.substr(at,end-at);
      const int first=stoi(range);
      auto dash=range.find('-');
      const int last=dash==string::npos?first:stoi(range.substr(dash+1));
      if(first<0||last>=450||first>last)throw runtime_error("Invalid index range");
      for(int i=first;i<=last;++i)jobs.push_back(i);
      if(end==string::npos)break;
      at=end+1;
    }
    for(int i:jobs){
      auto start=omp_get_wtime();
      string key=to_string(i);key=out+"/"+string(4-key.size(),'0')+key+".rgba";
      if(ifstream(key))throw runtime_error("Output exists: "+key);
      stage.width=w;stage.height=w*9/16;stage.samples=samples;
      auto readLens=[&](Camera& c,int n) {
        cameras.seekg(clamp(n,0,449)*32);
        Stage::readCamera(cameras,c);
      };
      readLens(stage.lens,i);readLens(stage.preceding,i-1);readLens(stage.following,i+1);
      // Absolutely no camera blending across editorial cuts.
      for(auto* neighbour:{&stage.preceding,&stage.following})
        if(length(neighbour->eye-stage.lens.eye)>.025f || fabsf(neighbour->fov-stage.lens.fov)>.45f)
          *neighbour=stage.lens;
      stage.openDuration=shutter;
      stage.model.prepare(folder,i,shutter,samples<7);
      auto trace=omp_get_wtime();
      ofstream output(key+".part",ios::binary);
      output.exceptions(ios::failbit|ios::badbit);
      stage.render(output);
      output.close();
      if(rename((key+".part").c_str(),key.c_str())!=0)throw runtime_error("Cannot finish frame");
      cout<<i<<" "<<stage.model.frame.seconds<<" "<<trace-start<<" "<<omp_get_wtime()-trace<<endl;
    }
  }catch(exception& e){
    cerr<<"Film exposure: "<<e.what()<<endl;return 1;
  }
}
