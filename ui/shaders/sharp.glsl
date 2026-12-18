//!HOOK MAIN
//!BIND HOOKED
//!DESC PLAYVIO Clear Detail
vec4 hook(){
  vec4 c=HOOKED_texOff(vec2(0.0));
  vec3 n=HOOKED_texOff(vec2(0.0,-1.0)).rgb, s=HOOKED_texOff(vec2(0.0,1.0)).rgb;
  vec3 w=HOOKED_texOff(vec2(-1.0,0.0)).rgb, e=HOOKED_texOff(vec2(1.0,0.0)).rgb;
  vec3 lo=min(c.rgb,min(min(n,s),min(w,e))), hi=max(c.rgb,max(max(n,s),max(w,e)));
  vec3 o=c.rgb+(c.rgb*4.0-n-s-w-e)*0.22;
  c.rgb=clamp(o,lo-0.04,hi+0.04);
  return c;
}
