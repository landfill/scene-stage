// On the orbital shell the upper and lower lids have independent contours.
// The upper lid follows an arc over the globe. A short row of fine lashes
// rotates down with its rim. All coordinates are local to the moving face.
  V eyeSurface(float x,float y,V tint) const {
    const auto& f=model.frame;
    if(y<268 || y>419 || x<744 || x>998)return tint;
    bool far=x>904;
    float t=far?(x-930)/55.f:(x-768)/90.f;
    if(t<=0 || t>=1)return tint;
    constexpr float nearUpper[]={303,306,310,314,317,320,323,325,328,332,343};
    constexpr float nearLower[]={303,307,314,321,328,334,338,338,336,338,343};
    constexpr float farUpper[]={374,371,371,372,374,376,379,382,386,389,397};
    constexpr float farLower[]={374,376,380,385,391,394,394,392,392,393,397};
    auto sample=[t](const float* a) {
      float k=t*10;int i=min(9,int(k));
      float h=k-i;
      float s=(a[i+1]-a[max(0,i-1)])*.5f, d=(a[min(10,i+2)]-a[i])*.5f;
      return a[i]+(a[i+1]-a[i])*h*h*(3-2*h)+h*(1-h)*(s*(1-h)-d*h);
    };
    float up=sample(far?farUpper:nearUpper),lo=sample(far?farLower:nearLower);
    if(y<up-16||y>lo+8)return tint;
    float w=sin(pi*t),blink=f.blink;
    float cap=up+blink*(lo-up+1.37f*w);
    const float gaze=clamp((f.look-.115f)*57.f,-3.5f,3.5f);
    if (y<lo+1&&y>up-1) {
      float sclera=smooth(up-.4f,up+2.f,y)*smooth(lo+.3f,lo-1.7f,y)*smooth(.09f,.25f,w);
      const float shift=gaze*(far?.67f:1.f);
      V iris=portrait.sample({(x-shift)/1672,(y-shift*.31f)/941,1});
      tint=mix(tint,iris,sclera);
    }
    if (blink<.002f)return tint;
    float s=cap-y;
    float cover=smooth(-.9f,.6f,s)*smooth(up-12.f,up-3.4f,y)*smooth(0,.134f,w)*smooth(0,.25f,blink);
    V edge=portrait.sample({x/1672.f,(up-7.f-min(s*.26f,3.f))/941.f,1});
    V dermis=portrait.sample({x/1672.f,(up-14.f+s*.24f)/941.f,1});
    V skin=mix(edge,dermis,.58f)*(.66f+.32f*smooth(-.5f,6.f,s));
    skin=skin*(.98f+.073f*(noise(1.8f*x,1.7f*y)-.5f));
    float fold=gaussian((s-9.f-1.78f*w)*.75f);
    skin=skin*(1.f-.22f*fold);
    float c=fabsf(s+.1f);
    float lash=gaussian(c/(1.29f+.88f*w))*(.88f+.12f*noise(1.7f*x,1));
    lash+=.47f*smooth(-6.f,-.3f,s)*smooth(1.f,0.f,s)*smooth(.42f,.93f,noise(x*.41f-y*.17f,.7f));
    tint=mix(tint,skin,cover);
    return mix(tint,{.016f,.005f,.0035f},sat(lash)*smooth(.01f,.29f,blink)*smooth(.02f,.23f,w));
  }
