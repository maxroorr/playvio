//!HOOK MAIN
//!BIND HOOKED
//!DESC PLAYVIO Silver Screen
vec4 hook(){ vec4 c=HOOKED_texOff(vec2(0.0)); float y=dot(c.rgb,vec3(0.2126,0.7152,0.0722)); c.rgb=vec3(y); return c; }
