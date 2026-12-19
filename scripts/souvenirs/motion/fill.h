    // Part of the broad ambient illumination of the keys comes from the
    // player's side. A moving finger shades this fill even when it does not
    // obstruct the smaller overhead source. Trace the actual occluder.
    if ((id==WHITE_KEY || id==BLACK_KEY) && n.z>.36f && depth==0 && fabsf(p.x)<.51f) {
      RNG fill{hash32(rng.state^0x5e491fbu),rng.sets,rng.sample};
      const V direction=fill.around(unit({.202f,-.404f,1.f}),.512f);
      Hit shade;
      shade.t=.185f;
      if(model.intersect({origin,direction},shade)) {
        const U m=model.triangles[shade.tri].id;
        if(m==SKIN || m==NAIL || m==CUFF || m==WOOL || m==FORMAL){
          const float strength=(1.f-smooth(.047f,.18f,shade.t))*smooth(.36f,.91f,n.z);
          diffuse=diffuse*mix(white,{.51f,.435f,.393f},strength);
        }
      }
    }
    if (id==SKIN) {
      const V local=a.reference*(1.f-h.u-h.v)+b.reference*h.u+c.reference*h.v;
      // Keep freckles, pores and fine hair attached to the skin as the hand
      // travels across the instrument. The accent dies out on glancing rays.
      V uv=handProjector.project(local);
      if(uv.x>.006f && uv.y>.006f && uv.x<.994f && uv.y<.994f && uv.z>0){
        V du{.00116f,0,0},dv{0,.00205f,0};
        V original=hands.sample(uv);
        V avg=(hands.sample(uv-du)+hands.sample(uv+du)+hands.sample(uv-dv)+hands.sample(uv+dv))*.25f;
        const float chroma=(original.x-original.y)/(.01f+original.x);
        float mask=smooth(.325f,.47f,chroma)*smooth(.09f,.26f,original.x)*
          smooth(.052f,.016f,fabsf(original.y-avg.y))*smooth(.12f,.51f,facing);
        const float accent=clamp((original.y-avg.y)*4.35f,-.132f,.12f);
        diffuse=diffuse*(1.f+accent*mask);
      }
      float touch=smooth(.748f,.722f,p.z);
      diffuse=diffuse*mix({1.034f,1.065f,1.012f},{.943f,.913f,.916f},touch);
    }
