// Plate colours are accumulated in linear light. A first group of rays
// estimates the error in display values, followed by progressively denser
// strata at silhouette edges, moving fingertips and sharp highlights.
  Camera preceding,following;
  float openDuration=.24f;
  static float code(float s){
    s=max(s,0.f);
    if(s>.76f)s=1-.24f*expf((.76f-s)/.24f);
    return s<.0031308f?12.92f*s:1.055f*powf(s,1.f/2.4f)-.055f;
  }
  static float vdc(U v){
    v=(v>>16)|(v<<16);
    v=((v>>8)&0x00ff00ff)|((v&0x00ff00ff)<<8);
    v=((v>>4)&0x0f0f0f0f)|((v&0x0f0f0f0f)<<4);
    v=((v>>2)&0x33333333)|((v&0x33333333)<<2);
    v=((v>>1)&0x55555555)|((v&0x55555555)<<1);
    return v*0x1.0p-32f;
  }
  Ray take(float x,float y,V disk) const {
    float t=(shutterTime*2.f-1.f)*openDuration;
    Ray center=lens.ray(x,y,disk);
    const auto& side=t<0?preceding:following;
    Ray end=side.ray(x,y,disk);
    return {mix(center.p,end.p,fabsf(t)),unit(mix(center.d,end.d,fabsf(t)))};
  }
  void render(ofstream& out) const {
    vector<uint8_t> rgba(size_t(width)*height*4);
    const auto strata=makeStrata(samples);
    uint64_t pathsTotal=0;
    #pragma omp parallel for schedule(dynamic,2) reduction(+:pathsTotal)
    for(int y=0;y<int(height);++y) {
      for(U x=0;x<width;++x) {
        U index=U(y)*width+x;
        RNG rng{hash32(index+19),strata};
        float ox=rng.next(),oy=rng.next(),az=rng.next(),rad=rng.next(),motion=rng.next();
        V total;
        float sum=0,second=0,error=0,high=0;
        U stop=min(8U,samples),k=0;
        do{
          for(;k<stop;++k) {
            float dx=fract(ox+k*.7548776662f),dy=fract(oy+k*.569840291f);
            float angle=2*pi*fract(az+k*.61803398875f);
            float r=sqrtf(fract(rad+k*.41421356237f));
            V disk={r*cosf(angle),r*sinf(angle),0};
            shutterTime=fract(motion+vdc(k));
            RNG paths{rng.state,strata,k};
            V incoming=radiance(take((x+dx)/width,(y+dy)/height,disk),paths);
            const float l=max(0.f,dot(incoming,{.24f,.66f,.10f}));
            // Keep the variance estimate monotonic even for sharp lights.
            const float compressed=sqrtf(l/(1.f+.30f*l));
            high=max(high,l);
            sum+=compressed;second+=compressed*compressed;
            total=total+min3(incoming,white*6.5f);
          }
          const float mean=sum/k;
          error=255*sqrtf(max(0.f,second/k-mean*mean)/max(1U,k-1));
          if(k==samples || (error<1.82f && high<.97f) || (k>=16 && error<3.2f))break;
          stop=min(2*stop,samples);
        }while(k<stop);
        pathsTotal+=k;
        V color=total/float(k);
        for(int i=0;i<3;++i)
          rgba[index*4+i]=uint8_t(sat(code(color[i]))*255+.5f);
        rgba[index*4+3]=uint8_t(clamp(error*4.f+.5f,0.f,255.f));
      }
    }
    out.write((char*)rgba.data(),rgba.size());
    cerr<<pathsTotal/double(width*height)<<" spp "<<flush;
  }
