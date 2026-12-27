// WebGL2 çizim katmanı: cilt, göz, teller, havlu, aletler.
// Birim milimetre, başlangıç noktası iki gözün ortası. Kaş işleri (s, y) silindir açılımında yapılır.
const Cizim = (() => {
const BOLGE = { s0: -75, y0: -10, w: 150, h: 60 };        // tel gölgesi ve tahriş dokusu
const YOGUR = 5;                                          // yüz hareketi sayısı
let gl, P = {}, T = {}, kafa, bone, goz, izgara, W = 1, H = 1, oran = 1;

const silindir = (x, y, z) => [Math.atan2(x, z + 70) * 82, y];

/* ---------- GLSL ortak ---------- */
const ORTAK = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
#define PI 3.14159265
vec2 cyl(vec3 p){ return vec2(atan(p.x,p.z+70.)*82.,p.y); }
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.xx+a.yz)*a.zy); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=.5; } return s; }
`;
// Aynı gürültünün dokudan okunan, telefonda hızlı hali
const ORTAK_D = ORTAK.replace(/float n2\([\s\S]*?f\.y\); }/, m => m.replace('n2(', 'n2h(') + '\nuniform sampler2D uGur; float n2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(uGur,(i+f+.5)/256.,0.).r; }');
const TENT = `
uniform vec4 uTC[3]; uniform vec3 uTV[3];
vec3 cadir(vec3 p){ vec3 d=vec3(0); for(int i=0;i<3;i++){ vec3 q=p-uTC[i].xyz; d+=uTV[i]*exp(-dot(q,q)/(uTC[i].w*uTC[i].w)); } return d; }
`;
const ISIK = `
uniform vec3 uCam;
const vec3 KP=vec3(-330.,360.,430.), FP=vec3(420.,60.,360.);
const vec3 KC=vec3(1.,.955,.89)*2.75, FC=vec3(1.,.97,.94)*.86;
float kutu(vec3 r,vec3 L,vec2 b,float e){ float t=dot(r,L); if(t<=.02) return 0.;
  vec3 U=normalize(cross(vec3(0,1,0),L)),V=cross(L,U); vec2 q=abs(vec2(dot(r,U),dot(r,V))/t);
  vec2 k=smoothstep(b+e,b-min(vec2(e),b*.9),q); vec2 g=b/(b+e*.45); return k.x*k.y*g.x*g.y; }
vec3 ortam(vec3 r,float ro){ float e=.018+ro*.75;
  vec3 c=mix(vec3(.10,.085,.075),vec3(.30,.31,.33),smoothstep(-.7,.9,r.y));
  c+=vec3(1.,.96,.9)*7.5*kutu(r,normalize(KP),vec2(.30,.36),e);
  c+=vec3(.75,.88,1.)*2.2*kutu(r,normalize(FP),vec2(.16,.42),e);
  float a=acos(clamp(r.z,-1.,1.)); float g=exp(-pow((a-.235)/(.022+ro*.35),2.))*(.022/(.022+ro*.3));
  return c+vec3(1.,.98,.95)*4.2*g; }
vec3 ton(vec3 c){ c*=.50; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
float ggx(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float vis(float nl,float nv,float a){ float k=a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
`;

/* ---------- cilt ---------- */
const CILT_V = ORTAK + TENT + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aA; layout(location=3) in vec4 aB;
uniform mat4 uVP; uniform float uW[5]; uniform sampler2D uM;
out vec3 vP,vR,vN; out vec3 vA; out vec2 vK;
vec3 mf(int k){ return texelFetch(uM,ivec2((gl_VertexID%204)*10+k,gl_VertexID/204),0).xyz; }
void main(){ vec3 p=aP,n=aN;
  for(int i=0;i<5;i++) if(uW[i]!=0.){ p+=uW[i]*mf(i); n+=uW[i]*mf(5+i); }
  // göz kapağı düz değil, göz küresinin üstünden yay çizerek kapanır
  { int e=aP.x>0.?0:1; float q=clamp(uW[e],0.,1.); vec3 ec=vec3(aP.x>0.?28.72:-28.72,0.,0.); float r0=length(aP-ec); if(q>.001&&q<.999&&r0<26.){ vec3 d=mf(e); float r1=length(aP+d-ec); p+=normalize(p-ec)*(mix(r0,r1,q)-length(aP+d*q-ec))*smoothstep(26.,20.,r0); } }
  p+=cadir(aP); vR=aP; vP=p; vN=n; float k=aP.x>0.?uW[0]:uW[1]; k=clamp(k,0.,1.);
  vA=mix(aA.xyz,vec3(aA.w,aB.xy),k); vK=aB.zw; gl_Position=uVP*vec4(p,1.); }`;

const CILT_F = ORTAK_D + TENT + ISIK + `
in vec3 vP,vR,vN; in vec3 vA; in vec2 vK; out vec4 o;
uniform sampler2D uDet,uGolge,uTahris;
uniform float uW[5]; uniform vec4 uTen; uniform vec3 uBen; uniform vec3 uCA[2],uCB[2]; uniform vec2 uCR;
vec3 cilt(float m,float h){ return vec3(.90,.80,.715)*exp(-m*vec3(1.18,1.76,2.40)-h*vec3(.10,1.20,.95)); }
float kap(vec3 p,vec3 L,vec3 a,vec3 b,float r){ // alet gölgesi: ışın ile doğru parçası arası
  vec3 u=b-a,w=p-a; float uu=dot(u,u),ul=dot(u,L),uw=dot(u,w),wl=dot(w,L),D=uu-ul*ul;
  float s=clamp((uw-ul*wl)/max(D,1e-4),0.,1.); float t=max(0.,s*ul-wl); vec3 q=p+L*t-a-u*s; float d=length(q);
  float y=.12*t+.25; return smoothstep(r-y,r+y,d)+(1.-smoothstep(r-y,r+y,d))*clamp(t*.012,0.,.75); }
void main(){
  vec3 N=normalize(vN),V=normalize(uCam-vP),R=vR; vec2 sy=cyl(R); float ax=abs(R.x);
  // çekilen derinin çadırı
  for(int i=0;i<3;i++){ vec3 q=R-uTC[i].xyz; float r2=uTC[i].w*uTC[i].w,g=exp(-dot(q,q)/r2); vec3 gr=dot(uTV[i],N)*g*(-2./r2)*q; N-=gr-N*dot(gr,N); }
  N=normalize(N);
  // bölgeler
  float kapak=exp(-pow((ax-29.5)/16.,2.)-pow((R.y-(R.y>0.?3.:-1.))/(R.y>0.?7.5:6.),2.));
  float alti=exp(-pow((ax-26.)/12.,2.)-pow((R.y+11.)/5.,2.));
  float burun=exp(-pow(R.x/13.,2.))*smoothstep(-50.,-38.,R.y)*smoothstep(4.,-22.,R.y);
  float kopru=exp(-pow(R.x/10.,2.)-pow((R.y-8.)/16.,2.));
  float yanak=exp(-pow((ax-42.)/17.,2.)-pow((R.y+33.)/16.,2.));
  float alin=smoothstep(24.,40.,R.y);
  float dudak=vK.x*(1.-smoothstep(.0,.6,vK.y)), islak=vK.y;
  // ince ayrıntı: gözenek + deri çizgileri
  vec2 u1=sy/12.; vec2 u2=mat2(.8,.6,-.6,.8)*sy/16.7+.37; 
  vec4 d1=texture(uDet,u1),d2=texture(uDet,u2);
  float karis=smoothstep(.35,.65,fbm(sy*.17)); vec4 dt=mix(d1,d2,karis);
  float goz=clamp(.55+.9*burun+.45*yanak+.3*kopru+.12*alin-.62*kapak-.3*alti,.12,1.6)*(1.-dudak)*(1.-islak);
  vec2 dn=(dt.xy*2.-1.);
  vec3 Ts=normalize(cross(vec3(0,1,0),N)),Ty=cross(N,Ts);
  vec2 b=dn*goz*.74; { vec2 q=sy*.85; float z=.7*n2h(q)+.3*n2h(q*2.3+5.); b+=vec2(z-.7*n2h(q+vec2(.5,0.))-.3*n2h(q*2.3+vec2(6.15,5.)),z-.7*n2h(q+vec2(0.,.5))-.3*n2h(q*2.3+vec2(5.,6.15)))*.15*(1.-dudak)*(1.-islak)*(1.-.5*kapak); } 
  // kapak kırışıkları, alın ve kaş arası çizgileri
  if(kapak>.02){ float kr=sin(R.y*5.2+fbm(sy*.35)*9.+ax*.12); b.y+=kapak*.10*kr*(.4+n2(sy*1.3)); }
  if(alin>.01){ float al=R.y+3.2*sin(sy.x*.045)+2.4*fbm(vec2(sy.x*.05,R.y*.08)); float dal=sin(al*.72); 
  b.y+=(.035+.42*max(uW[3],0.))*alin*smoothstep(64.,48.,ax)*cos(al*.72)*exp(-pow((dal+1.)*1.4,2.))*1.4; }
  float cat=exp(-pow((R.y-17.)/8.,2.)); float cx=(ax-5.2-R.y*.05)/1.1; b.x+=sign(R.x)*uW[2]*cat*.7*cx*exp(-cx*cx);
  if(dudak>.01) b.x+=dudak*.30*sin(R.x*4.4+fbm(sy*.8)*7.)*(.4+.6*n2(sy*1.7));
  vec4 th=vec4(0); float gd=0.,gy=0.; vec2 bu=(sy-vec2(${BOLGE.s0}.,${BOLGE.y0}.))/vec2(${BOLGE.w}.,${BOLGE.h}.);
  bool ic=all(greaterThan(bu,vec2(0)))&&all(lessThan(bu,vec2(1)))&&R.z>-25.;
  if(ic){ th=texture(uTahris,bu); vec2 e=vec2(.9/1024.,0.),f=vec2(0.,.9/410.);
    vec2 gr=vec2(texture(uTahris,bu+e).g-texture(uTahris,bu-e).g,texture(uTahris,bu+f).g-texture(uTahris,bu-f).g);
    vec2 g2=vec2(texture(uTahris,bu+e*4.).r-texture(uTahris,bu-e*4.).r,texture(uTahris,bu+f*4.).r-texture(uTahris,bu-f*4.).r);
    b+=gr*.55-g2*.8; vec4 s0=texture(uGolge,bu); gd=s0.r; gy=textureLod(uGolge,bu,3.2).r*.62+textureLod(uGolge,bu,4.8).r*.5; }
  float jel=smoothstep(.05,.6,th.b); b*=1.-.6*jel;
  vec3 Nd=normalize(N+Ts*b.x+Ty*b.y);
  // renk: melanin + hemoglobin
  float le=fbm(sy*.075+4.),ki=fbm(sy*.42),mi=fbm(sy*2.1);
  float m=uTen.x*(1.+.22*(le-.5)+.16*(ki-.5)), h=uTen.y*(1.+.5*(ki-.5)+.35*(le-.5)+.35*(mi-.5));
  h+=.12*burun+.10*yanak+.05*kapak+.05*alti+.03*kopru; m+=.05*alti+.02*kapak+.03*smoothstep(50.,68.,ax);
  if(uTen.z>0.){ vec2 fp=sy*.62; vec2 fi=floor(fp); for(int k=0;k<4;k++){ vec2 c=fi+vec2(k&1,k>>1)-.5; c=floor(c); vec2 r=h22(c); float rr=(.10+.24*r.x*r.x); 
      float cil=smoothstep(rr,rr*.35,length(fp-c-.2-.6*h22(c+7.))+.10*(mi-.5)); m+=cil*uTen.z*step(.42,r.y)*(.35+.5*r.x)*(.25+burun+yanak+.6*kopru+.25*alin); } }
  if(uBen.z>0.){ float bd=length(sy-uBen.xy); float bn=smoothstep(uBen.z,uBen.z*.55,bd+.18*(mi-.5)); m+=bn*1.3; Nd=normalize(Nd+(Ts*(sy.x-uBen.x)+Ty*(sy.y-uBen.y))*bn*.32); }
  h+=.60*(1.-exp(-1.15*th.r))+.9*th.g+dudak*.66+islak*.34; m+=.06*th.r+.12*th.g+dudak*.05-islak*m*.55;
  h*=1.+uW[2]*.18*exp(-pow((R.y-8.)/22.,2.));
  float bosluk=mix(1.,.80+.24*dt.z,goz); 
  vec3 alb=cilt(max(m,0.),max(h,0.)); alb*=mix(vec3(1),vec3(.95,.97,1.01),alti*.5);
  float sacli=smoothstep(56.,66.,R.y+max(0.,ax-40.)*.45)*step(-20.,R.z); alb*=1.-.35*sacli;
  float kan=smoothstep(.25,.7,th.a); alb=mix(alb,vec3(.30,.012,.010),kan);
  // aydınlatma: her renk derinin içinde farklı yol alır
  vec3 L=normalize(KP-vP),F=normalize(FP-vP); float ao=vA.x,kv=vA.y,fv=vA.z;
  float ts=min(kap(vP,L,uCA[0],uCB[0],uCR.x),kap(vP,L,uCA[1],uCB[1],uCR.y)); 
  vec3 Nr=normalize(mix(N,Nd,.22)),Ng=normalize(mix(N,Nd,.62)); vec3 sar=vec3(.30,.17,.12);
  vec3 kl3=vec3(dot(Nr,L),dot(Ng,L),dot(Nd,L)),fl3=vec3(dot(Nr,F),dot(Ng,F),dot(Nd,F));
  vec3 dk=max((kl3+sar)/((1.+sar)*(1.+sar)),0.),df=max((fl3+sar)/((1.+sar)*(1.+sar)),0.);
  dk=mix(dk,dk*dk*(3.-2.*dk)*1.05,.25);
  vec3 kvs=pow(vec3(max(kv,1e-3)),vec3(.80,.95,1.0))*mix(vec3(1),vec3(ts),vec3(.80,.90,.93));
  vec3 tel=1.-vec3(.66,.80,.84)*clamp(gd*.85+gy*.85,0.,1.);
  vec3 aos=pow(vec3(max(ao,1e-3)),vec3(.62,.95,1.05));
  vec3 am=mix(vec3(.165,.140,.125),vec3(.34,.345,.36),N.y*.5+.5)*1.12+vec3(.20,.195,.19)*max(N.z,0.);
  vec3 dif=KC*dk*kvs*tel+FC*df*pow(vec3(max(fv,1e-3)),vec3(.65,.95,1.05))*mix(vec3(1),tel,.6)+am*aos*mix(vec3(1),tel,.55);
  vec3 c=alb*bosluk*dif;
  // parlaklık: iki lob + ortam
  float yag=clamp(.42+.75*burun+.35*kopru+.22*alin+.16*yanak-.06*kapak,.2,1.3); float r1=mix(.44,.35,yag)+.10*(ki-.5),r2=.62; float f0=.028;
  r1=mix(r1,.30,dudak); r1=mix(r1,.11,islak); r1=mix(r1,.13,jel); r1=mix(r1,.12,kan); yag=mix(yag,1.4,max(islak,jel)); yag=mix(yag,.9,dudak); f0=mix(f0,.036,max(max(jel,islak),kan));
  float nv=max(dot(Nd,V),.03); vec3 sp=vec3(0);
  for(int i=0;i<2;i++){ vec3 l=i==0?L:F; vec3 cc=i==0?KC*kv*ts*tel:FC*fv*tel; float nl=max(dot(Nd,l),0.); vec3 hv=normalize(l+V); float nh=max(dot(Nd,hv),0.),fr=f0+(1.-f0)*pow(1.-max(dot(hv,V),0.),5.);
    float a1=r1*r1+.055,a2=r2*r2+.06; sp+=cc*nl*fr*(ggx(nh,a1)*vis(nl,nv,a1)*.62*yag+ggx(nh,a2)*vis(nl,nv,a2)*.55); }
  float fe=f0+(1.-f0)*pow(1.-nv,5.)*.55; sp+=ortam(reflect(-V,Nd),mix(.55,.10,max(jel,max(islak*.8,kan))))*fe*pow(ao,1.4)*mix(.45,1.1,max(jel,max(islak,kan)))*tel;
  c+=sp*PI*.62*mix(1.,.55+.6*dt.z,goz);
  c=mix(c,vec3(.16,.20,.17),smoothstep(-128.,-160.,R.y));
  o=vec4(ton(c),1.); o.rgb+=(h21(gl_FragCoord.xy)-.5)*.006; }`;

/* ---------- deri ayrıntı dokusu (bir kez üretilir, döşenir) ---------- */
const DETAY_F = ORTAK + `
in vec2 vU; out vec4 o;
vec3 vor(vec2 p,float n,float tur){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,n); vec2 r=h22(c+tur*17.3); vec2 q=g+.12+.76*r-f; float d=dot(q,q); if(d<a){ b=a;a=d;id=h21(c+tur*3.1); }else if(d<b)b=d; }
  return vec3(sqrt(a),sqrt(b),id); }
float yuk(vec2 u){ u=fract(u); float h=.62;
  vec2 w=vec2(sin(u.y*6.2832*3.)*.006+sin(u.x*6.2832*5.)*.004,sin(u.x*6.2832*4.)*.006);
  vec3 a=vor((u+w)*20.,20.,1.); h-=.20*smoothstep(.20,.0,a.y-a.x);
  vec3 b=vor((u-w)*43.,43.,2.); h-=.11*smoothstep(.24,.0,b.y-b.x); h+=.05*(b.z-.5)+.05*(a.z-.5);
  vec3 c=vor((u+w*.5)*97.,97.,3.); h-=.045*smoothstep(.30,.0,c.y-c.x);
  vec3 p=vor(u*13.,13.,4.); float r=mix(.05,.115,p.z); h-=.46*exp(-pow(p.x/r,2.))*step(.22,p.z); h+=.05*exp(-pow((p.x-r*2.1)/(r*.9),2.))*step(.22,p.z);
  return h; }
void main(){ float e=1./1024.; float h=yuk(vU),x=yuk(vU+vec2(e,0))-yuk(vU-vec2(e,0)),y=yuk(vU+vec2(0,e))-yuk(vU-vec2(0,e));
  vec2 n=-vec2(x,y)*9.; n/=max(1.,length(n)); o=vec4(n*.5+.5,h,1.); }`;
const TAM_V = ORTAK + `out vec2 vU; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vU=p; gl_Position=vec4(p*2.-1.,.99999,1.); }`;

/* ---------- arka plan ---------- */
const FON_F = ORTAK + ISIK + `
in vec2 vU; out vec4 o; uniform vec2 uKay; uniform vec2 uBoy;
void main(){ vec2 p=(vU-.5)*uBoy+uKay; float f=fbm(p*.012+2.)*.6+fbm(vec2(p.x*.02+p.y*.012,p.y*.006))*.7;
  vec3 c=mix(vec3(.085,.115,.095),vec3(.34,.41,.36),smoothstep(.25,1.,f)); c*=mix(1.15,.55,smoothstep(-160.,200.,p.x-p.y*.6)); o=vec4(ton(c),1.); o.rgb+=(h21(gl_FragCoord.xy)-.5)*.012; }`;

/* ---------- göz ---------- */
const GOZ_V = ORTAK + `
layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uM0; uniform mat3 uG; uniform float uYan; out vec3 vP,vL;
void main(){ float th=acos(clamp(aP.z,-1.,1.)); float k=max(0.,1.-th*th/(.43*.43)); vec3 l=aP*(15.52+.78*k*sqrt(k)); vL=l; vP=uG*l+uM0; gl_Position=uVP*vec4(vP,1.); }`;
const GOZ_F = ORTAK_D + ISIK + `
in vec3 vP,vL; out vec4 o; uniform mat3 uG; uniform vec3 uM0,uIris; uniform float uUst[9],uAlt[9],uBebek,uKizar,uYas;
float egri(float a[9],float x){ float f=clamp((x+14.)/28.,0.,1.)*8.; int i=int(min(floor(f),7.)); return mix(a[i],a[i+1],f-float(i)); }
void main(){
  vec3 q=vL,V=normalize(uCam-vP); float th=acos(clamp(normalize(q).z,-1.,1.)); vec3 nl=normalize(q);
  if(th<.43){ float k=max(0.,1.-th*th/(.43*.43)); float dr=-.78*1.5*sqrt(k)*2.*th/(.43*.43); vec3 yo=normalize(vec3(q.xy,1e-4)); vec3 tt=normalize(cross(cross(nl,vec3(0,0,1)),nl)); nl=normalize(nl+tt*dr/15.9*(th>.004?1.:0.)); }
  vec3 N=normalize(uG*nl),Vl=normalize(transpose(uG)*V);
  float x=vP.x-uM0.x,y=vP.y-uM0.y,ust=egri(uUst,x),alt=egri(uAlt,x),du=ust-y,da=y-alt;
  // göz akı
  vec2 pc=vec2(atan(q.y,q.x),th); float dam=0.; for(int i=0;i<3;i++){ float fi=float(i); float a=pc.x*(5.+fi*4.)+fbm(vec2(pc.y*9.+fi*7.,pc.x*2.))*3.2; dam+=smoothstep(.075,.0,abs(fract(a)-.5))*smoothstep(.45,1.1,pc.y+.25*h11(floor(a)+fi*31.))*(.5+.5*n2(vec2(pc.y*30.,a)))/(1.+fi*.8); }
  vec3 ak=vec3(.70,.665,.62); float ko=smoothstep(8.,14.5,abs(x)); ak=mix(ak,vec3(.62,.36,.31),ko*.55); ak=mix(ak,vec3(.60,.16,.13),clamp(dam*(.20+.5*uKizar+.25*ko),0.,.8)); ak*=mix(vec3(1),vec3(1.,.80,.76),uKizar*.6);
  // iris: korneadan kırılan ışın
  vec3 rl=refract(-Vl,nl,1./1.336); float z0=14.05; float t=(z0-q.z)/min(rl.z,-.05); vec2 ip=q.xy+rl.xy*max(t,0.); float r=length(ip)/6.05,a=atan(ip.y,ip.x);
  float pr=uBebek/6.05; float lif=fbm(vec2(a*14.,r*3.2))*.55+fbm(vec2(a*34.+r*2.,r*5.))*.45; float lf2=abs(sin(a*23.+fbm(vec2(a*6.,r*4.))*7.));
  float yaka=smoothstep(.05,.0,abs(r-(pr+.17+.05*n2(vec2(a*7.,1.)))));
  vec3 ir=uIris*(.30+1.5*lif*lif+.30*lf2*lif); ir=mix(ir,uIris.grb*vec3(1.1,1.0,.9)*.45+uIris*.55,smoothstep(pr+.26,pr+.02,r)*.45); ir*=1.+.45*yaka; ir*=mix(1.,.16,smoothstep(.76,1.02,r)); ir*=smoothstep(pr-.03,pr+.045,r);
  vec3 L=normalize(KP-vP),Ll=normalize(transpose(uG)*L); float kos=.55+1.1*pow(clamp(dot(normalize(vec2(ip)+1e-4),-Ll.xy/max(length(Ll.xy),.01))*.5+.5,0.,1.),2.)*smoothstep(.1,.9,r);
  float sin_=smoothstep(.365,.425,th+.012*(n2(vec2(a*9.,3.))-.5));
  float nk=max(dot(N,L),0.),nf=max(dot(N,normalize(FP-vP)),0.);
  vec3 isk=KC*(nk*.75+.12)*.40+FC*(nf*.6+.1)*.4+vec3(.30,.295,.29);
  float g1=smoothstep(-.4,4.6,du),g2=smoothstep(-.3,2.2,da); float oc=mix(.16,1.,g1)*mix(.52,1.,g2)*mix(1.,.55,ko);
  vec3 c=mix(ir*kos*1.75,ak*1.28,sin_)*isk*oc;
  // yaş çizgisi ve yansıma
  float yas=smoothstep(.62+uYas*.5,.10,da)*step(-.6,da); vec3 Ns=normalize(N+vec3(0,1.1,.25)*yas); Ns=normalize(Ns+vec3(n2(vP.xy*1.7)-.5,n2(vP.yx*1.9+9.)-.5,0.)*.035*sin_);
  vec3 rf=reflect(-V,Ns); float fr=.025+.975*pow(1.-max(dot(Ns,V),0.),5.); float kir=smoothstep(.2,1.9,du+.35*sin(x*5.)+.2*sin(x*11.3)); 
  c+=ortam(rf,mix(.0,.05,sin_))*(fr*1.35+.008)*mix(.10,1.,kir)*(1.+yas*1.2); o=vec4(ton(c),1.); }`;

/* ---------- teller: kaş, kirpik, ayva tüyü, fırça kılı, ip ---------- */
const TEL_ORT = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aT; layout(location=2) in vec4 aS; layout(location=3) in vec4 aU;`;
const TEL_V = ORTAK + TENT + TEL_ORT + `
uniform mat4 uVP,uMo; uniform vec3 uCam; uniform float uW[5],uPx,uDeform,uEnAz; uniform sampler2DArray uIz;
out vec3 vP,vT,vYan; out vec4 vS; out float vHw,vKap,vF; out vec2 vSy;
void main(){ vec3 p=aP,t=aT; vec2 sy=aU.xy;
  if(uDeform>.5&&(aU.w<9.||aU.w>13.5)){ vec2 u=(sy-vec2(-110.,-95.))/vec2(220.,185.); vec3 ds=vec3(0); for(int i=0;i<5;i++) if(uW[i]!=0.) ds+=uW[i]*texture(uIz,vec3(u,float(i))).xyz; p+=ds+cadir(p); }
  p=(uMo*vec4(p,1.)).xyz; t=normalize(mat3(uMo)*t); vec3 V=normalize(uCam-p); vec3 y=normalize(cross(t,V)+1e-5);
  float px=uPx/max(dot(uCam-p,uCam-p),1.)*length(uCam-p); float hw=aS.z*.5*px; float g=max(hw,uEnAz)+.55; vKap=aS.z<=0.?0.:min(1.,hw/uEnAz); vHw=g;
  p+=y*aS.x*(aS.z<=0.?0.:g/px); vP=p; vT=t; vYan=y; vS=aS; vF=aU.w; vSy=sy; gl_Position=uVP*vec4(p,1.); }`;
const TEL_F = ORTAK + ISIK + `
in vec3 vP,vT,vYan; in vec4 vS; in float vHw,vKap,vF; in vec2 vSy; out vec4 o; uniform vec3 uRenk,uUc; uniform float uSap; uniform float uParla;
float k(float tl,float th,float n){ return pow(sqrt(max(0.,1.-th*th)),n); }
void main(){ float a=clamp(vHw*(1.-abs(vS.x)),0.,1.)*vKap*(vF<9.?smoothstep(-.01,.055,vS.y):1.); if(a<.004) discard;
  float f=vF; vec3 V=normalize(uCam-vP),T=normalize(vT); float w=clamp(vS.x*vHw/max(vHw-.55,.3),-1.,1.); vec3 N=normalize(cross(vYan,T)); if(dot(N,V)<0.) N=-N; vec3 n=normalize(N*sqrt(max(0.,1.-w*w*.9))+vYan*w*.95);
  vec3 c=mix(uRenk,uUc,smoothstep(.25,1.,vS.y))*(.72+.6*fract(vS.w*7.31)); float pr=uParla;
  if(f>.5&&f<1.5) c=mix(c,vec3(.62,.80,.30),.50); 
  if(f>10.5&&f<11.5){ c=vec3(.80,.74,.66); pr*=.5; } if(f>11.5&&f<12.5){ c=vec3(.90,.88,.84)*(.80+.2*sin(vS.y*140.+w*2.)); pr*=.15; }
  if(f>12.5){ c=vec3(.10,.10,.11); } if(f>13.5){ c=vec3(.95,.94,.90); pr=0.; a*=.34+.42*smoothstep(.25,.6,n2(vSy*7.)+.25*n2(vSy*23.)); }
  vec3 s=vec3(0); float acik=dot(c,vec3(.34));
  for(int i=0;i<2;i++){ vec3 L=normalize((i==0?KP:FP)-vP),LC=i==0?KC:FC; vec3 H=normalize(L+V); float tl=dot(T,L); float d=sqrt(max(0.,1.-tl*tl)); float nl=clamp(dot(n,L)*.6+.4,0.,1.);
    float t1=dot(normalize(T+N*.09),H),t2=dot(normalize(T-N*.13),H); float sp1=k(0.,t1,95.),sp2=k(0.,t2,26.);
    s+=LC*nl*(c*d*.50+vec3(.034)*sp1*pr*1.7+c*sp2*pr*.55*(1.+acik)); }
  s+=c*vec3(.30,.29,.28)*1.15; float dip=mix(uSap,1.,smoothstep(0.,.45,vS.y)); s*=dip; o=vec4(ton(s),1.)*a; }`;
// Tel gölgesi: teller ışığın tersine kaydırılıp deri açılımına çizilir
const TELG_V = ORTAK + TEL_ORT + `
out float vX,vG; void main(){ vec2 dp=vec2(.62,-.66)*aU.z; vec2 q=aU.xy+dp; vec3 t=aT; vec2 ts=normalize(vec2(dot(t,vec3(cos(aU.x/82.),0.,-sin(aU.x/82.))),t.y)+1e-5);
  float g=aS.z<=0.||aU.w>8.?0.:(.085+aU.z*.10); q+=vec2(-ts.y,ts.x)*aS.x*g; vX=aS.x; vG=clamp(aS.z*9.5,0.,1.)*mix(1.,.45,clamp(aU.z*.55,0.,1.))*(1.-.55*aS.y*aS.y);
  vec2 u=(q-vec2(${BOLGE.s0}.,${BOLGE.y0}.))/vec2(${BOLGE.w}.,${BOLGE.h}.); gl_Position=vec4(u*2.-1.,0.,1.); }`;
const TELG_F = ORTAK + `in float vX,vG; out vec4 o; void main(){ float a=(1.-vX*vX)*vG*.72; o=vec4(a,0.,0.,a); }`;

/* ---------- tahriş damgaları ---------- */
const DAMGA_V = ORTAK + `layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; out vec2 vU; out vec4 vC;
void main(){ vU=aP.zw; vC=aC; vec2 u=(aP.xy-vec2(${BOLGE.s0}.,${BOLGE.y0}.))/vec2(${BOLGE.w}.,${BOLGE.h}.); gl_Position=vec4(u*2.-1.,0.,1.); }`;
const DAMGA_F = ORTAK + `in vec2 vU; in vec4 vC; out vec4 o; void main(){ float d=dot(vU,vU); if(d>1.) discard; o=vC*pow(1.-d,2.); }`;

/* ---------- aletler ve havlu ---------- */
const ALET_V = ORTAK + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; uniform mat4 uVP,uMo; uniform vec2 uAc; out vec3 vP,vN,vL; out vec4 vM;
void main(){ vec3 p=aP,n=aN; if(aM.y!=0.){ if(uAc.y<.5){ p.x+=aM.y*uAc.x*pow(max(0.,1.-max(p.z,0.)/86.),1.35); } else { float a=aM.y*uAc.x,c=cos(a),s=sin(a); float z=p.z-24.; p=vec3(c*p.x+s*z,p.y,-s*p.x+c*z+24.); n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); } }
  vL=aP; vM=aM; vP=(uMo*vec4(p,1.)).xyz; vN=mat3(uMo)*n; gl_Position=uVP*vec4(vP,1.); }`;
const ALET_F = ORTAK + ISIK + `in vec3 vP,vN,vL; in vec4 vM; out vec4 o; uniform vec3 uBoya;
void main(){ vec3 N=normalize(vN),V=normalize(uCam-vP); if(dot(N,V)<0.) N=-N; float mt=vM.x; vec3 c; vec3 L=normalize(KP-vP);
  if(mt<.5){ // fırçalanmış çelik
    float ciz=n2(vec2((vL.x+vL.y)*30.,vL.z*.35))-.5+.5*(n2(vec2((vL.x-vL.y)*80.,vL.z*.5))-.5); vec3 yv=normalize(cross(N,vec3(.3,.1,1.)));
    float tr=vM.z; N=normalize(N+yv*ciz*.055);
    vec3 bz=mix(vec3(.80,.79,.77),uBoya,vM.w); vec3 r=reflect(-V,N); float fr=pow(1.-max(dot(N,V),0.),5.); float ro=mix(.20,.34,vM.w); c=ortam(r,ro)*mix(bz,vec3(1),fr)*mix(1.05,.45,vM.w)+bz*vM.w*(KC*max(dot(N,L),0.)*.26+.10);
    if(tr>0.) c*=.72+.42*smoothstep(-.3,.5,sin(vL.z*3.4)); 
  } else if(mt<1.5){ // plastik sap
    c=uBoya*(KC*max(dot(N,L),0.)*.32+FC*max(dot(N,normalize(FP-vP)),0.)*.3+.16)+ortam(reflect(-V,N),.12)*(.04+.6*pow(1.-max(dot(N,V),0.),5.)); }
  else { // pamuk
    float f=fbm(vL.xy*2.2+vL.z*1.7); N=normalize(N+(vec3(n2(vL.xy*5.),n2(vL.yz*5.),n2(vL.zx*5.))-.5)*.8); c=vec3(.86,.85,.82)*(.75+.4*f)*(KC*(dot(N,L)*.4+.45)*.36+vec3(.30)); c+=ortam(reflect(-V,N),.2)*.05*vM.w; }
  o=vec4(ton(c),1.); }`;
const HAVLU_V = ORTAK + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aO; uniform mat4 uVP; out vec3 vP,vN; out float vO; void main(){ vP=aP; vN=aN; vO=aO; gl_Position=uVP*vec4(aP,1.); }`;
const HAVLU_F = ORTAK + ISIK + `in vec3 vP,vN; in float vO; out vec4 o; uniform vec3 uHavlu;
void main(){ vec3 N=normalize(vN),V=normalize(uCam-vP),A=abs(N); vec2 u=A.z>A.x&&A.z>A.y?vP.xy:A.y>A.x?vP.xz:vP.zy; u*=1.15;
  vec2 i=floor(u*2.2),f=fract(u*2.2)-.5; vec2 r=h22(i)-.5; float uz=clamp(1.2-fwidth(u.x+u.y)*2.4,0.,1.); float dg=mix(.55,smoothstep(.62,.05,length(f-r*.45)),uz); float il=mix(.5,n2(u*9.)*.5+n2(u*21.)*.5,uz);
  vec3 Ts=normalize(cross(vec3(0,1,0),N)),Ty=cross(N,Ts); N=normalize(N+(Ts*(f.x-r.x*.45)+Ty*(f.y-r.y*.45))*dg*.9*uz+(Ts*(n2(u*7.)-.5)+Ty*(n2(u*7.+5.)-.5))*.7*uz);
  vec3 L=normalize(KP-vP),F=normalize(FP-vP); float ao=vO*mix(.62,1.05,dg)*mix(.8,1.1,il); vec3 c=uHavlu*(KC*clamp(dot(N,L)*.62+.30,0.,1.)*.46+FC*clamp(dot(N,F)*.6+.4,0.,1.)*.4+vec3(.26))*ao*1.5;
  c+=uHavlu*pow(1.-max(dot(normalize(vN),V),0.),3.)*.22*ao; o=vec4(ton(c),1.); }`;

/* ---------- yardımcılar ---------- */
function program(ad, v, f) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); p['_' + t] = h; }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(ad + ': ' + gl.getProgramInfoLog(p) + gl.getShaderInfoLog(p['_' + gl.VERTEX_SHADER]) + gl.getShaderInfoLog(p['_' + gl.FRAGMENT_SHADER]));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); }
  return P[ad] = { p, u };
}
const tampon = (veri, tur = gl.ARRAY_BUFFER, kul = gl.STATIC_DRAW) => { gl.bindVertexArray(null); const b = gl.createBuffer(); gl.bindBuffer(tur, b); gl.bufferData(tur, veri, kul); return b; };
function doku(w, h, ic, bi, ti, veri, o = {}) {
  const t = gl.createTexture(), h2 = o.katman ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D; gl.bindTexture(h2, t);
  if (o.katman) gl.texImage3D(h2, 0, ic, w, h, o.katman, 0, bi, ti, veri); else gl.texImage2D(h2, 0, ic, w, h, 0, bi, ti, veri);
  gl.texParameteri(h2, gl.TEXTURE_MIN_FILTER, o.min || gl.LINEAR); gl.texParameteri(h2, gl.TEXTURE_MAG_FILTER, o.mag || gl.LINEAR);
  gl.texParameteri(h2, gl.TEXTURE_WRAP_S, o.sar || gl.CLAMP_TO_EDGE); gl.texParameteri(h2, gl.TEXTURE_WRAP_T, o.sar || gl.CLAMP_TO_EDGE); return t;
}
const hedef = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
function dizi(ozellik, idx) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  for (const [yer, buf, n, tip, norm, adim, kay] of ozellik) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(yer); gl.vertexAttribPointer(yer, n, tip || gl.FLOAT, !!norm, adim || 0, kay || 0); }
  if (idx) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v;
}
function normaller(p, t) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z; }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
const yarim = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return v => { f[0] = v; const x = u[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x >>> 13 & 1023; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | e << 10 | m; }; })();

/* ---------- geometriyi aç ---------- */
async function veriAc() {
  const b = Uint8Array.from(atob(YUZ.veri), c => c.charCodeAt(0));
  const r = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); YUZ.veri = null;
  const A = { '<i2': Int16Array, '<i4': Int32Array, '|u1': Uint8Array };
  return k => { const [o, n, t] = YUZ.bas[k]; return new A[t](r, o, n); };
}
const coz = (d, n, k, olcek) => { const m = d.length / n, o = new Float32Array(d.length); for (let c = 0; c < m; c++) { let s = 0; for (let i = 0; i < n; i++) { s += d[c * n + i]; o[i * m + c] = s * olcek; } } return o; };
const cozT = d => { const o = new Uint32Array(d.length); let s = 0; for (let i = 0; i < d.length; i++) o[i] = s += d[i]; return o; };

const IZ = { s0: -110, y0: -95, a: .5, nx: 441, ny: 371 };
/** (s, y) ızgarası: yüzey konumu, normali ve yüz hareketleri */
function izgaraKur(p, n, t, m) {
  const { s0, y0, a, nx, ny } = IZ, N = nx * ny, yr = new Float32Array(N).fill(-1), k = new Float32Array(N * 3), nn = new Float32Array(N * 3), mo = m.map(() => new Float32Array(N * 3));
  for (let i = 0; i < t.length; i += 3) {
    const I = [t[i], t[i + 1], t[i + 2]], q = I.map(j => { const x = p[j * 3], y = p[j * 3 + 1], z = p[j * 3 + 2]; return [(Math.atan2(x, z + 70) * 82 - s0) / a, (y - y0) / a, Math.hypot(x, z + 70)]; });
    if (p[I[0] * 3 + 2] < -45) continue;
    const [A, B, C] = q, d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - .01)), x1 = Math.min(nx - 1, Math.floor(Math.max(A[0], B[0], C[0]) + .01)), Y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - .01)), Y1 = Math.min(ny - 1, Math.floor(Math.max(A[1], B[1], C[1]) + .01));
    for (let y = Y0; y <= Y1; y++) for (let x = x0; x <= x1; x++) {
      const v = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d, w = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d, u = 1 - v - w;
      if (u < -.02 || v < -.02 || w < -.02) continue; const r = u * A[2] + v * B[2] + w * C[2], g = y * nx + x; if (r <= yr[g]) continue; yr[g] = r;
      for (let c = 0; c < 3; c++) { k[g * 3 + c] = u * p[I[0] * 3 + c] + v * p[I[1] * 3 + c] + w * p[I[2] * 3 + c]; nn[g * 3 + c] = u * n[I[0] * 3 + c] + v * n[I[1] * 3 + c] + w * n[I[2] * 3 + c]; for (let e = 0; e < m.length; e++) mo[e][g * 3 + c] = u * m[e][I[0] * 3 + c] + v * m[e][I[1] * 3 + c] + w * m[e][I[2] * 3 + c]; }
    }
  }
  const al = (dizi, s, y, o) => { let fx = Math.min(nx - 1.001, Math.max(0, (s - s0) / a)), fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / a)); const x = fx | 0, yy = fy | 0; fx -= x; fy -= yy; const g = (yy * nx + x) * 3, h = g + nx * 3;
    for (let c = 0; c < 3; c++) o[c] = (dizi[g + c] * (1 - fx) + dizi[g + 3 + c] * fx) * (1 - fy) + (dizi[h + c] * (1 - fx) + dizi[h + 3 + c] * fx) * fy; return o; };
  const yari = (s, y) => { const x = Math.round((s - s0) / a), q = Math.round((y - y0) / a); return x < 0 || q < 0 || x >= nx || q >= ny ? -1 : yr[q * nx + x]; };
  return { yer: (s, y, o = [0, 0, 0]) => al(k, s, y, o), nor: (s, y, o = [0, 0, 0]) => { al(nn, s, y, o); const l = Math.hypot(...o) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; }, yari, mo, al,
    kay: (s, y, w, o = [0, 0, 0]) => { const q = [0, 0, 0]; o[0] = o[1] = o[2] = 0; for (let e = 0; e < w.length; e++) if (w[e]) { al(mo[e], s, y, q); for (let c = 0; c < 3; c++) o[c] += w[e] * q[c]; } return o; } };
}

/* ---------- tel tamponları ---------- */
const TN = 14;                       // köşe başına sayı
class Teller {
  constructor(adet, nokta, dinamik) { this.a = adet; this.k = nokta; this.v = new Float32Array(adet * nokta * 2 * TN); this.b = tampon(this.v, gl.ARRAY_BUFFER, dinamik ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const ix = new Uint32Array(adet * (nokta - 1) * 6); let q = 0; for (let i = 0; i < adet; i++) for (let j = 0; j < nokta - 1; j++) { const o = (i * nokta + j) * 2; ix.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], q); q += 6; }
    const S = TN * 4; this.vao = dizi([[0, this.b, 3, 0, 0, S, 0], [1, this.b, 3, 0, 0, S, 12], [2, this.b, 4, 0, 0, S, 24], [3, this.b, 4, 0, 0, S, 40]], tampon(ix, gl.ELEMENT_ARRAY_BUFFER)); this.n = ix.length; this.kirli = [1e9, -1]; }
  /** noktalar: [x,y,z,s,y,h] dizisi, kalinlik(t) mm */
  yaz(i, nok, kal, rast, bayrak = 0) { const { k, v } = this; let o = i * k * 2 * TN; const son = nok.length - 1;
    for (let j = 0; j < k; j++) { const c = nok[Math.min(j, son)], a = nok[Math.max(0, Math.min(j, son) - 1)], b = nok[Math.min(son, j + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1, t = j / (k - 1), g = kal(t);
      for (let y = -1; y < 2; y += 2) { v[o++] = c[0]; v[o++] = c[1]; v[o++] = c[2]; v[o++] = tx / l; v[o++] = ty / l; v[o++] = tz / l; v[o++] = y; v[o++] = t; v[o++] = g; v[o++] = rast; v[o++] = c[3] || 0; v[o++] = c[4] || 0; v[o++] = c[5] || 0; v[o++] = bayrak; } }
    this.isaret(i); }
  sil(i) { const { k, v } = this; for (let j = i * k * 2 * TN; j < (i + 1) * k * 2 * TN; j += TN) v[j + 8] = 0; this.isaret(i); }
  isaret(i) { this.kirli[0] = Math.min(this.kirli[0], i); this.kirli[1] = Math.max(this.kirli[1], i); }
  gonder() { if (this.kirli[1] < 0) return false; const s = this.k * 2 * TN, [a, b] = this.kirli; gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferSubData(gl.ARRAY_BUFFER, a * s * 4, this.v, a * s, (b - a + 1) * s); this.kirli = [1e9, -1]; return true; }
}

/* ---------- kurulum ---------- */
let telGolgeF, tahrisF, damgaB, damgaV, damgaN = 0, bosV;
async function kur(cv, ilerle) {
  gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw Error('webgl2');
  gl.getExtension('EXT_color_buffer_half_float'); const an = gl.getExtension('EXT_texture_filter_anisotropic');
  const al = await veriAc(); await ilerle(.35);
  const { n, nt, cn } = YUZ.bas, pos = coz(al('pos'), n, 3, .01), tri = cozT(al('tri')), m = []; for (let i = 0; i < YOGUR; i++) m.push(coz(al('m' + i), n, 3, 1 / YUZ.bas.mq));
  const nor = normaller(pos, tri), mn = m.map(d => { const q = new Float32Array(pos.length); for (let i = 0; i < q.length; i++) q[i] = pos[i] + d[i]; const r = normaller(q, tri); for (let i = 0; i < q.length; i++) r[i] -= nor[i]; return r; }); await ilerle(.55);
  const ad = al('att'), att = new Uint8Array(ad.length), na = ad.length / n; for (let c = 0; c < na; c++) { let s = 0; for (let i = 0; i < n; i++) { s = s + ad[c * n + i] & 255; att[i * na + c] = s; } }
  const ab = tampon(att); kafa = { n: tri.length, vao: dizi([[0, tampon(pos), 3], [1, tampon(nor), 3], [2, ab, 4, gl.UNSIGNED_BYTE, 1, 8, 0], [3, ab, 4, gl.UNSIGNED_BYTE, 1, 8, 4]], tampon(tri, gl.ELEMENT_ARRAY_BUFFER)) };
  const sat = Math.ceil(n / 204), md = new Uint16Array(2040 * sat * 4); for (let i = 0; i < n; i++) for (let e = 0; e < 10; e++) { const o = ((i / 204 | 0) * 2040 + i % 204 * 10 + e) * 4, s = e < 5 ? m[e] : mn[e - 5]; for (let c = 0; c < 3; c++) md[o + c] = yarim(s[i * 3 + c]); }
  T.m = doku(2040, sat, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, md, { min: gl.NEAREST, mag: gl.NEAREST });
  izgara = izgaraKur(pos, nor, tri, m); await ilerle(.75);
  const { nx, ny } = IZ, g2 = new Uint16Array(nx * ny * 5 * 4); for (let e = 0; e < 5; e++) for (let i = 0; i < nx * ny; i++) for (let c = 0; c < 3; c++) g2[(e * nx * ny + i) * 4 + c] = yarim(izgara.mo[e][i * 3 + c]);
  T.iz = doku(nx, ny, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, g2, { katman: 5 });
  // havlu
  const cp = coz(al('cpos'), cn, 3, .01), ct = cozT(al('ctri')); bone = { n: ct.length, vao: dizi([[0, tampon(cp), 3], [1, tampon(normaller(cp, ct)), 3], [2, tampon(al('cao')), 1, gl.UNSIGNED_BYTE, 1]], tampon(ct, gl.ELEMENT_ARRAY_BUFFER)) };
  // göz küresi (ön taraf sık)
  { const v = [], ix = [], A = 56, B = 64; for (let i = 0; i <= A; i++) { const t = 1.9 * (i / A) ** 1.15; for (let j = 0; j <= B; j++) { const a = j / B * Math.PI * 2; v.push(Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)); } } for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const o = i * (B + 1) + j; ix.push(o, o + B + 1, o + 1, o + 1, o + B + 1, o + B + 2); }
    goz = { n: ix.length, vao: dizi([[0, tampon(new Float32Array(v)), 3]], tampon(new Uint32Array(ix), gl.ELEMENT_ARRAY_BUFFER)) }; }
  program('cilt', CILT_V, CILT_F); program('fon', TAM_V, FON_F); program('goz', GOZ_V, GOZ_F); program('tel', TEL_V, TEL_F); program('telg', TELG_V, TELG_F); program('damga', DAMGA_V, DAMGA_F); program('alet', ALET_V, ALET_F); program('havlu', HAVLU_V, HAVLU_F); program('detay', TAM_V, DETAY_F); await ilerle(.9);
  bosV = gl.createVertexArray();
  T.det = doku(1024, 1024, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { min: gl.LINEAR_MIPMAP_LINEAR, sar: gl.REPEAT }); hedef(T.det); gl.viewport(0, 0, 1024, 1024); gl.disable(gl.DEPTH_TEST); gl.useProgram(P.detay.p); gl.bindVertexArray(bosV); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, T.det); gl.generateMipmap(gl.TEXTURE_2D); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  { const g = new Uint8Array(65536); for (let i = 0; i < 65536; i++) g[i] = Math.random() * 256; T.gur = doku(256, 256, gl.R8, gl.RED, gl.UNSIGNED_BYTE, g, { sar: gl.REPEAT }); }
  T.golge = doku(2048, 820, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { min: gl.LINEAR_MIPMAP_LINEAR }); gl.generateMipmap(gl.TEXTURE_2D); telGolgeF = hedef(T.golge);
  T.tahris = doku(1024, 410, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null); tahrisF = hedef(T.tahris);
  damgaB = tampon(4, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); damgaV = dizi([[0, damgaB, 4, 0, 0, 32, 0], [1, damgaB, 4, 0, 0, 32, 16]]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); await ilerle(1); return izgara;
}

function ag(p, n, m, idx) { return { n: idx.length, vao: dizi([[0, tampon(new Float32Array(p)), 3], [1, tampon(new Float32Array(n)), 3], [2, tampon(new Float32Array(m)), 4]], tampon(new Uint32Array(idx), gl.ELEMENT_ARRAY_BUFFER)) }; }

function telGolge(liste) { gl.bindFramebuffer(gl.FRAMEBUFFER, telGolgeF); gl.viewport(0, 0, 2048, 820); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(P.telg.p);
  for (const t of liste) { gl.bindVertexArray(t.vao); gl.drawElements(gl.TRIANGLES, t.n, gl.UNSIGNED_INT, 0); } gl.bindTexture(gl.TEXTURE_2D, T.golge); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }

/** damgalar: [s, y, yarıçap, r, g, b, a] */
function tahris(liste) { const v = new Float32Array(liste.length * 48); let o = 0; for (const [s, y, r, ...c] of liste) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) { v.set([s + a * r, y + b * r, a, b, ...c], o); o += 8; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, tahrisF); gl.viewport(0, 0, 1024, 410); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindBuffer(gl.ARRAY_BUFFER, damgaB); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW); gl.useProgram(P.damga.p); gl.bindVertexArray(damgaV); gl.drawArrays(gl.TRIANGLES, 0, liste.length * 6); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }

const bagla = (u, yer, t, h = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + yer); gl.bindTexture(h, t); gl.uniform1i(u, yer); gl.activeTexture(gl.TEXTURE0); };
const BIRIM = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** k: { VP, cam, px, w, tc, tv, ten, ben, kapA, kapB, kapR, gozler, havlu, aletler:[{ag,M,ac,boya}], teller:[{t,renk,uc,...}], fon } */
function ciz(k, w, h) {
  W = w; H = h; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE);
  let q = P.cilt; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, k.VP); gl.uniform3fv(q.u.uCam, k.cam); gl.uniform1fv(q.u.uW, k.w); gl.uniform4fv(q.u.uTC, k.tc); gl.uniform3fv(q.u.uTV, k.tv); gl.uniform4fv(q.u.uTen, k.ten); gl.uniform3fv(q.u.uBen, k.ben); gl.uniform3fv(q.u.uCA, k.kapA); gl.uniform3fv(q.u.uCB, k.kapB); gl.uniform2fv(q.u.uCR, k.kapR);
  bagla(q.u.uM, 0, T.m); bagla(q.u.uDet, 1, T.det); bagla(q.u.uGolge, 2, T.golge); bagla(q.u.uTahris, 3, T.tahris); bagla(q.u.uGur, 4, T.gur); gl.bindVertexArray(kafa.vao); gl.drawElements(gl.TRIANGLES, kafa.n, gl.UNSIGNED_INT, 0);
  q = P.goz; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, k.VP); gl.uniform3fv(q.u.uCam, k.cam); gl.uniform3fv(q.u.uIris, k.iris); gl.uniform1f(q.u.uBebek, k.bebek); gl.uniform1f(q.u.uKizar, k.kizar); gl.uniform1f(q.u.uYas, k.yas); bagla(q.u.uGur, 4, T.gur); gl.bindVertexArray(goz.vao);
  for (const g of k.gozler) { gl.uniform3fv(q.u.uM0, g.m); gl.uniformMatrix3fv(q.u.uG, false, g.R); gl.uniform1fv(q.u.uUst, g.ust); gl.uniform1fv(q.u.uAlt, g.alt); gl.drawElements(gl.TRIANGLES, goz.n, gl.UNSIGNED_INT, 0); }
  gl.disable(gl.CULL_FACE);
  q = P.havlu; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, k.VP); gl.uniform3fv(q.u.uCam, k.cam); gl.uniform3fv(q.u.uHavlu, k.havlu); gl.bindVertexArray(bone.vao); gl.drawElements(gl.TRIANGLES, bone.n, gl.UNSIGNED_INT, 0);
  q = P.alet; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, k.VP); gl.uniform3fv(q.u.uCam, k.cam);
  for (const a of k.aletler) { gl.uniformMatrix4fv(q.u.uMo, false, a.M); gl.uniform2fv(q.u.uAc, a.ac); gl.uniform3fv(q.u.uBoya, a.boya); gl.bindVertexArray(a.ag.vao); gl.drawElements(gl.TRIANGLES, a.ag.n, gl.UNSIGNED_INT, 0); }
  q = P.fon; gl.useProgram(q.p); gl.depthFunc(gl.LEQUAL); gl.uniform2fv(q.u.uKay, k.fon.kay); gl.uniform2fv(q.u.uBoy, k.fon.boy); gl.uniform3fv(q.u.uCam, k.cam); gl.bindVertexArray(bosV); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); q = P.tel; gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uVP, false, k.VP); gl.uniform3fv(q.u.uCam, k.cam); gl.uniform1fv(q.u.uW, k.w); gl.uniform4fv(q.u.uTC, k.tc); gl.uniform3fv(q.u.uTV, k.tv); gl.uniform1f(q.u.uPx, k.px); bagla(q.u.uIz, 0, T.iz, gl.TEXTURE_2D_ARRAY);
  for (const t of k.teller) { gl.uniformMatrix4fv(q.u.uMo, false, t.M || BIRIM); gl.uniform1f(q.u.uDeform, t.M ? 0 : 1); gl.uniform1f(q.u.uEnAz, t.enaz || .55); gl.uniform3fv(q.u.uRenk, t.renk); gl.uniform3fv(q.u.uUc, t.uc || t.renk); gl.uniform1f(q.u.uSap, t.sap ?? .62); gl.uniform1f(q.u.uParla, t.parla ?? 1); gl.bindVertexArray(t.t.vao); gl.drawElements(gl.TRIANGLES, t.t.n, gl.UNSIGNED_INT, 0); }
  gl.depthMask(true);
}
return { kur, ciz, Teller, ag, telGolge, tahris, silindir, BOLGE, get gl() { return gl; } };
})();
