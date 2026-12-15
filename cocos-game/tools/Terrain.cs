// Offline terrain rasterizer for the Cocos project. Coordinates match Campaign.battlefield.
using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Collections.Generic;
class Terrain {
 const int W=1052,H=1494;
 static Bitmap props=new Bitmap("assets/resources/art/props.png"),village=new Bitmap("tools/village.png");
 static Bitmap castleTop=new Bitmap("tools/castle-topdown.png"),castleSouth=new Bitmap("tools/castle-southgate.png"),buildingsTop=new Bitmap("tools/buildings-topdown.png");
 static Random rng;
 static Graphics g;
 static int stage,river;
 static int[] bridges;
 static List<Point> slots=new List<Point>();
 static float[] distance;
 static int Rand(int n){return rng.Next(n);}
 static int Clip(double v){return (int)Math.Max(0,Math.Min(255,v));}
 static double Hash(int x,int y){
   unchecked{uint h=(uint)(x*2246822519L+y*3266489917L+stage*8971);
    h=(h^(h>>16))*0x7feb352d;h=(h^(h>>15))*0x846ca68b;return (h^(h>>16))/4294967295.0-.5;}
 }
 static double Noise(double x,double y,double s){
   double u=x/s,v=y/s;int a=(int)Math.Floor(u),b=(int)Math.Floor(v);u-=a;v-=b;
   u=u*u*(3-2*u);v=v*v*(3-2*v);
   return (Hash(a,b)*(1-u)+Hash(a+1,b)*u)*(1-v)+(Hash(a,b+1)*(1-u)+Hash(a+1,b+1)*u)*v;
 }
 static void Segment(int x,int y,int u,int v){
   int dx=u-x,dy=v-y;
   for(int j=Math.Max(0,Math.Min(y,v)-75);j<=Math.Min(H-1,Math.Max(y,v)+75);j++)
   for(int i=Math.Max(0,Math.Min(x,u)-75);i<=Math.Min(W-1,Math.Max(x,u)+75);i++){
     double t=Math.Max(0,Math.Min(1,((i-x)*dx+(j-y)*dy)/(double)Math.Max(1,dx*dx+dy*dy)));
     double a=i-x-t*dx,b=j-y-t*dy;
     distance[j*W+i]=Math.Min(distance[j*W+i],(float)Math.Sqrt(a*a+b*b));
   }
 }
 static double Bend(int x){return river+16*Math.Sin(x/104.0)+(stage==9&&x<300?45*(1-Math.Cos(Math.PI*(300-x)/300)):stage==9&&x>820?52.5*(1-Math.Cos(Math.PI*(x-820)/232)):0);}
 static void Paint(Bitmap b,bool painted){
   var bits=b.LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadWrite,PixelFormat.Format32bppArgb);
   byte[] data=new byte[bits.Stride*H];Marshal.Copy(bits.Scan0,data,0,data.Length);
   int[] colors={
     0,
     0x96b842, // 1: sunny spring forest
     0x587a54, // 2: misty spider woods
     0xa08e3e, // 3: warm autumn camp
     0x849f3f, // 4: lush creek valley
     0,        // 5: painted twin-fork-bridges
     0x938846, // 6: rocky canyon
     0x5b8040, // 7: deep pine wolf valley
     0xa1b83b, // 8: golden pastoral plains
     0x4d764e, // 9: murky plague swamp
     0x929347, // 10: golden-moss sacred ruins
     0x8c6844, // 11: iron-ochre mine gorge
     0x385d54, // 12: moonlit shadow forest
     0x98b044, // 13: thriving royal outskirts
     0x6e6658, // 14: scorched troll highlands
     0xa67644  // 15: twilight tyrant citadel
   };
   int c=painted?0:colors[stage];
   byte[] turf=new byte[data.Length];
   using(var src=new Bitmap("tools/"+(stage==6||stage==10||stage==11||stage==14||stage==15?"hills":"grassland")+".png"))
   using(var field=new Bitmap(src,W,H)){
     if(stage%2==1)field.RotateFlip(RotateFlipType.RotateNoneFlipX);
     if(stage%3==1)field.RotateFlip(RotateFlipType.RotateNoneFlipY);
     var raw=field.LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
     Marshal.Copy(raw.Scan0,turf,0,turf.Length);field.UnlockBits(raw);
   }
   for(int y=0;y<H;y++)for(int x=0;x<W;x++){
     int k=(y*W+x)*4;
     double r=data[k+2],gr=data[k+1],bl=data[k];
     double hill=Noise(x,y*1.45,150),clump=Noise(x,y*1.5,42),grain=Noise(x,2*y,9),bitsy=Hash(x,y);
     double l=hill*62+clump*31+grain*25+bitsy*22;
     if(!painted){
       double edge=Math.Min(1,Math.Max(0,(Math.Min(x,W-1-x)-20)/108.0));
       double dirt=Math.Max(0,-hill-clump*.32-.12);
       r=r*(1-edge)+(((c>>16)&255)+l+65*dirt)*edge;
       gr=gr*(1-edge)+(((c>>8)&255)+l-27*dirt)*edge;
       bl=bl*(1-edge)+((c&255)+l*.47+24*dirt)*edge;
       double factor=stage==12?.48:stage==14||stage==15?.64:stage==9||stage==11?.60:.84;
       double mix=factor*(.88+hill*.15);
       r=r*(1-mix)+turf[k+2]*mix;
       gr=gr*(1-mix)+turf[k+1]*mix;
       bl=bl*(1-mix)+turf[k]*mix;
       if(stage==12){r*=.71;gr*=.73;bl+=40;}
       if(stage==9){r*=.75;gr*=.84;bl+=19;}
       if(stage==2){r*=.82;gr*=.89;bl+=18;}
       if(stage==14){r*=.84;gr*=.82;bl+=10;}
       if(stage==15){r=r*1.04+12;gr*=.84;bl*=.74;}
       double d=distance[y*W+x],road=d+grain*6+clump*11+bitsy*3.5;
       if(road<62){
         double f=Math.Min(1,(54.5-road)/4.5);if(f<0)f=0;
         double shade=bitsy*17+grain*20+clump*25+hill*18;
         // Seamless unified wide dirt road: zero parallel lane/track stripes, only organic edge shading & natural worn center
         if(road>48.0)shade-=90;else if(road>44.0)shade-=36;else if(road>40.5)shade+=15;
         double wornCenter=Math.Max(0,1-d/44.0);
         shade+=wornCenter*(8+clump*6);
         double soilWarm=Math.Max(0,hill*.6+clump*.4);
         double a=stage==6||stage==11?204:stage==12?143:stage==9?169:232;
         double rr=a+shade+soilWarm*10,gg=a*.76+shade+soilWarm*4,bb=a*.47+shade-soilWarm*4;

         // Kingdom Rush 2.5D sunken-road relief: strong south-facing grass bank thickness & cast shadow
         double dNorth=distance[Math.Max(0,y-13)*W+x]+grain*5+clump*9;
         double dNorthNear=distance[Math.Max(0,y-6)*W+x]+grain*5+clump*9;
         if(dNorth>53.5&&road<54.5){
           if(dNorthNear>53.7){
             // 6px rich dark-brown earthen embankment cut-face right under the grass lip
             double lip=Math.Min(1,(dNorthNear-53.7)/4.5);
             rr=rr*(1-lip)+(72+clump*18)*lip;
             gg=gg*(1-lip)+(50+clump*14)*lip;
             bb=bb*(1-lip)+(26+clump*8)*lip;
           }else{
             // 7px crisp cast shadow thrown onto the sunken dirt road below
             double sh=Math.Min(1,(dNorth-53.5)/7.0)*.52;
             rr*=1-sh;gg*=1-sh;bb*=1-sh*.85;
           }
         }
         r=r*(1-f)+rr*f;gr=gr*(1-f)+gg*f;bl=bl*(1-f)+bb*f;
       }else{
         // Prominent dark-emerald overhanging lip & sunlit bevel on the south edge of elevated grass islands
         double dSouth=distance[Math.Min(H-1,y+9)*W+x]+grain*5+clump*9;
         if(dSouth<53.0&&road>=54.5&&road<68.5){
           double overhang=Math.Min(1,(53.0-dSouth)/5.5);
           if(road<59.5){
             r=r*(1-overhang*.52)+26*overhang*.52;
             gr=gr*(1-overhang*.52)+58*overhang*.52;
             bl=bl*(1-overhang*.52)+16*overhang*.52;
           }else{
             r+=20*overhang;gr+=22*overhang;bl+=5*overhang;
           }
         }
         // Clean, soft sunlit lawn cushion around tower build pads (zero visual clutter)
         for(int si=0;si<slots.Count;si++){
           int dx=x-slots[si].X,dy=y-slots[si].Y;
           int d2=dx*dx+dy*dy;
           if(d2<58*58){
             double sf=1-Math.Sqrt(d2)/58.0;
             double sm=sf*sf*.36;
             r=r*(1-sm)+(148+hill*14)*sm;
             gr=gr*(1-sm)+(182+hill*14)*sm;
             bl=bl*(1-sm)+(66+hill*8)*sm;
             break;
           }
         }
       }
       if(river>0){
         double v=Math.Abs(y-Bend(x)+clump*8+grain*4);
         if(v<66){
           if(v>56){
             double bankF=Math.Min(1,(66-v)/5.0);
             r=r*(1-bankF)+(96+l*.55)*bankF;
             gr=gr*(1-bankF)+(82+l*.6)*bankF;
             bl=bl*(1-bankF)+(46+l*.4)*bankF;
           }
           else if(v>48){
             double shoal=(v-48)/8.0;
             double foam=shoal>.65?36*(shoal-.65)/.35:0;
             r=48+shoal*46+foam+clump*16;
             gr=stage==9?120+shoal*24+foam:164+shoal*28+foam+clump*14;
             bl=stage==9?102+shoal*18+foam:178+shoal*22+foam+clump*10;
           }
           else{
             double depth=1-v/48.0;
             double caustic=clump*24+grain*10+bitsy*6;
             r=16+(1-depth)*26+caustic;
             gr=stage==9?92+(1-depth)*30+caustic:114+(1-depth)*52+caustic;
             bl=stage==9?86+(1-depth)*24+caustic:152+(1-depth)*36+caustic;
           }
         }
       }
     }else{
       double mix=Math.Max(0,Math.Min(.66,(gr-r-6)/38)) * Math.Min(1,Math.Max(0,(gr-75)/65));
       if(stage==5&&(y>1160||Math.Abs(y-365)<85))mix=0;
       r=r*(1-mix)+turf[k+2]*mix+l*.12;gr=gr*(1-mix)+turf[k+1]*mix+l*.1;bl=bl*(1-mix)+turf[k]*mix;
     }
     switch(stage){
       case 3:r*=1.06;gr*=.96;bl*=.86;break;
       case 13:r*=1.03;gr*=.98;bl*=.94;break;
     }
     data[k+2]=(byte)Clip(r);data[k+1]=(byte)Clip(gr);data[k]=(byte)Clip(bl);
   }
   Marshal.Copy(data,0,bits.Scan0,data.Length);b.UnlockBits(bits);
 }
 static void Oval(int x,int y,int w,int h,Color col){
   using(var brush=new SolidBrush(col))g.FillEllipse(brush,x-w/2,y-h/2,w,h);
 }
 static void DirtPatch(int x,int y,int w,int h){
   Oval(x,y,w+14,h+10,Color.FromArgb(62,118,86,44));
   Oval(x,y,w,h,Color.FromArgb(95,186,144,86));
   Oval(x-w/6,y-h/8,w/2,h/2,Color.FromArgb(65,222,184,122));
 }
 static void Footpath(int x1,int y1,int x2,int y2,int width){
   int steps=Math.Max(6,(int)(Math.Sqrt((x2-x1)*(x2-x1)+(y2-y1)*(y2-y1))/14));
   for(int i=0;i<=steps;i++){
     double t=i/(double)steps;
     int px=(int)(x1+(x2-x1)*t+Math.Sin(t*6.2)*5);
     int py=(int)(y1+(y2-y1)*t+Math.Cos(t*5.1)*4);
     Oval(px,py,width+6,width+2,Color.FromArgb(55,104,76,38));
     Oval(px,py,width,width-3,Color.FromArgb(92,196,158,100));
   }
 }
 static void MineRails(int x1,int y1,int x2,int y2){
   using(var tie=new Pen(Color.FromArgb(195,94,62,36),5))
   using(var rail=new Pen(Color.FromArgb(205,154,162,172),2.4f)){
     for(int i=0;i<7;i++){
       double t=i/6.0;
       float mx=(float)(x1+(x2-x1)*t),my=(float)(y1+(y2-y1)*t);
       g.DrawLine(tie,mx-13,my+7,mx+13,my-7);
     }
     g.DrawLine(rail,x1-8,y1+4,x2-8,y2+4);
     g.DrawLine(rail,x1+8,y1-4,x2+8,y2-4);
   }
 }
 static void DrawWaterBuckets(int x,int y){
   foreach(var o in new[]{new[]{0,0},new[]{15,5}}){
     int bx=x+o[0],by=y+o[1];
     Oval(bx,by+7,17,8,Color.FromArgb(110,24,20,12));
     using(var dark=new SolidBrush(Color.FromArgb(235,54,32,16)))
     using(var wood=new SolidBrush(Color.FromArgb(245,168,112,58)))
     using(var band=new Pen(Color.FromArgb(220,64,68,78),1.6f))
     using(var wire=new Pen(Color.FromArgb(215,92,98,108),1.3f)){
       g.FillRectangle(dark,bx-7,by-4,14,12);
       g.FillRectangle(wood,bx-6,by-3,12,10);
       g.DrawLine(band,bx-6,by+3,bx+6,by+3);
       g.DrawArc(wire,bx-6,by-10,12,9,180,180);
     }
     Oval(bx,by-4,13,6,Color.FromArgb(240,68,40,20));
     Oval(bx,by-4,9,4,Color.FromArgb(235,72,188,228));
     Oval(bx-1,by-5,4,2,Color.FromArgb(215,216,252,255));
   }
 }
 static void DrawSupplyCrates(int x,int y){
   // Two 50-degree cross-braced wooden crates + one iron-banded oak barrel
   Oval(x+6,y+14,54,20,Color.FromArgb(105,24,20,12));
   foreach(var c in new[]{new[]{x-14,y-4,22},new[]{x+8,y+2,20}}){
     int cx=c[0],cy=c[1],sz=c[2];
     using(var dark=new SolidBrush(Color.FromArgb(235,56,34,18)))
     using(var top=new SolidBrush(Color.FromArgb(245,204,152,88)))
     using(var face=new SolidBrush(Color.FromArgb(245,154,102,52)))
     using(var trim=new Pen(Color.FromArgb(220,76,46,22),1.7f)){
       g.FillRectangle(dark,cx-1,cy-1,sz+2,sz+2);
       g.FillRectangle(top,cx+1,cy+1,sz-2,sz/2);
       g.FillRectangle(face,cx+1,cy+sz/2+1,sz-2,sz/2-2);
       g.DrawRectangle(trim,cx+1,cy+1,sz-2,sz-2);
       g.DrawLine(trim,cx+1,cy+sz/2,cx+sz-1,cy+sz/2);
       g.DrawLine(trim,cx+2,cy+sz/2+1,cx+sz-2,cy+sz-2);
     }
   }
   // Small oak barrel tucked beside the crates
   int rx=x+24,ry=y-2;
   Oval(rx,ry+11,16,7,Color.FromArgb(115,24,20,12));
   using(var dark=new SolidBrush(Color.FromArgb(235,54,32,16)))
   using(var oak=new SolidBrush(Color.FromArgb(245,148,92,46)))
   using(var iron=new Pen(Color.FromArgb(220,66,70,80),1.7f)){
     g.FillEllipse(dark,rx-8,ry-6,16,19);
     g.FillEllipse(oak,rx-6,ry-4,12,15);
     g.DrawLine(iron,rx-7,ry+1,rx+7,ry+1);
     g.DrawLine(iron,rx-7,ry+7,rx+7,ry+7);
   }
   Oval(rx,ry-4,12,5,Color.FromArgb(235,198,144,82));
 }
 static void DrawFeedingTrough(int x,int y){
   // 50-degree pasture wooden feeding trough brimming with golden hay + side water trough
   Oval(x,y+9,54,16,Color.FromArgb(105,24,22,12));
   using(var dark=new SolidBrush(Color.FromArgb(238,56,34,18)))
   using(var wood=new SolidBrush(Color.FromArgb(245,152,98,48)))
   using(var rim=new SolidBrush(Color.FromArgb(245,198,144,82))){
     g.FillRectangle(dark,x-25,y-9,50,18);
     g.FillRectangle(wood,x-23,y-1,46,9);
     g.FillRectangle(rim,x-23,y-7,46,7);
   }
   // Golden hay mounds & loose straws inside the trough
   for(int k=-2;k<=2;k++){
     Oval(x+k*8,y-5+(k%2),13,7,Color.FromArgb(245,232,188,64));
     Oval(x+k*8-1,y-7+(k%2),7,4,Color.FromArgb(230,255,228,118));
   }
   using(var straw=new Pen(Color.FromArgb(210,236,192,68),1.4f)){
     for(int k=-3;k<=3;k++)g.DrawLine(straw,x+k*6,y+5,x+k*6+Rand(7)-3,y+10);
   }
 }
 static void DrawChoppedStump(int x,int y,bool withAxe){
   Oval(x,y+7,28,12,Color.FromArgb(115,24,22,12));
   // Flared tree roots gripping the earth
   using(var root=new Pen(Color.FromArgb(225,88,54,28),3.4f)){
     g.DrawLine(root,x-10,y+4,x-16,y+9);
     g.DrawLine(root,x+10,y+4,x+16,y+9);
     g.DrawLine(root,x,y+6,x+3,y+12);
   }
   using(var dark=new SolidBrush(Color.FromArgb(238,54,32,16)))
   using(var bark=new SolidBrush(Color.FromArgb(245,126,78,40))){
     g.FillRectangle(dark,x-11,y-6,22,14);
     g.FillRectangle(bark,x-9,y-5,18,12);
   }
   Oval(x,y-6,22,11,Color.FromArgb(240,66,40,20));
   Oval(x,y-6,18,8,Color.FromArgb(245,228,192,128));
   using(var ring=new Pen(Color.FromArgb(150,156,112,62),1.1f))g.DrawEllipse(ring,x-5,y-9,10,5);
   if(withAxe){
     // Embedded steel woodcutter's axe with oak handle angled upward-right
     using(var hDark=new Pen(Color.FromArgb(235,54,32,16),5.2f))
     using(var hWood=new Pen(Color.FromArgb(245,188,132,68),3.0f)){
       g.DrawLine(hDark,x+2,y-9,x+20,y-22);
       g.DrawLine(hWood,x+2,y-9,x+20,y-22);
     }
     using(var steel=new SolidBrush(Color.FromArgb(245,176,192,206)))
     using(var edge=new Pen(Color.FromArgb(235,52,58,68),1.6f)){
       Point[] blade={new Point(x-2,y-6),new Point(x+6,y-13),new Point(x+11,y-8),new Point(x+3,y-4)};
       g.FillPolygon(steel,blade);g.DrawPolygon(edge,blade);
     }
   }
 }
 static void DrawSignpost(int x,int y){
   Oval(x+4,y+16,24,9,Color.FromArgb(115,24,22,12));
   using(var dark=new SolidBrush(Color.FromArgb(238,52,32,16)))
   using(var post=new SolidBrush(Color.FromArgb(245,148,96,48)))
   using(var board=new SolidBrush(Color.FromArgb(245,204,154,88)))
   using(var pen=new Pen(Color.FromArgb(235,56,34,18),1.7f)){
     // Vertical timber post
     g.FillRectangle(dark,x-4,y-24,8,40);
     g.FillRectangle(post,x-2,y-22,4,36);
     // Upper arrow pointing right
     Point[] rArrow={new Point(x-12,y-20),new Point(x+16,y-20),new Point(x+23,y-15),new Point(x+16,y-10),new Point(x-12,y-10)};
     g.FillPolygon(board,rArrow);g.DrawPolygon(pen,rArrow);
     // Lower arrow pointing left
     Point[] lArrow={new Point(x+12,y-8),new Point(x-16,y-8),new Point(x-23,y-3),new Point(x-16,y+2),new Point(x+12,y+2)};
     g.FillPolygon(board,lArrow);g.DrawPolygon(pen,lArrow);
   }
   using(var ink=new Pen(Color.FromArgb(165,92,56,28),1.2f)){
     g.DrawLine(ink,x-7,y-15,x+12,y-15);
     g.DrawLine(ink,x-12,y-3,x+7,y-3);
   }
 }
 static void DrawClotheslinePosts(int x,int y,int w){
   int half=w/2;
   foreach(int px in new[]{x-half,x+half}){
     Oval(px+2,y+12,14,6,Color.FromArgb(105,24,22,12));
     using(var dark=new SolidBrush(Color.FromArgb(238,54,32,16)))
     using(var wood=new SolidBrush(Color.FromArgb(245,164,108,56))){
       g.FillRectangle(dark,px-3,y-18,7,30);
       g.FillRectangle(wood,px-2,y-17,4,28);
     }
   }
 }
 static void DrawWaterfallBase(int x,int y,int sz){
   // Turquoise cascade plunge pool framed by genuine hand-painted mossy cliff rocks
   Oval(x+14,y+20,sz*2+16,sz+10,Color.FromArgb(145,28,130,154));
   Oval(x+14,y+20,sz+18,sz/2+8,Color.FromArgb(175,182,246,252));
   Stamp(5,x-4,y-22,94);
   Stamp(27,x+22,y-14,56);
 }
 static void DrawRiverBoulder(int x,int y,int r){
   Oval(x+2,y+5,r*2+12,r+10,Color.FromArgb(120,14,48,60));
   Oval(x,y+2,r*2+6,r+6,Color.FromArgb(195,196,250,255));
   Stamp(5,x,y-4,r*2+16);
 }
 static void DrawPuddle(int x,int y,int w,int h){
   Oval(x,y,w+6,h+4,Color.FromArgb(92,86,62,36));
   Oval(x,y,w,h,Color.FromArgb(148,96,144,158));
   Oval(x-w/6,y-h/5,w/2,h/3,Color.FromArgb(115,198,236,246));
 }
 static void DrawStonePillar(int x,int y,int h,bool broken){
   // 50-degree carved ancient temple stone column with stepped plinth, fluting, moss & glowing cyan rune
   Oval(x+5,y+10,36,14,Color.FromArgb(120,24,26,18));
   using(var dark=new SolidBrush(Color.FromArgb(238,52,50,44)))
   using(var plinth=new SolidBrush(Color.FromArgb(245,154,150,136)))
   using(var shaft=new SolidBrush(Color.FromArgb(245,186,182,166)))
   using(var hi=new SolidBrush(Color.FromArgb(150,232,228,210)))
   using(var sh=new SolidBrush(Color.FromArgb(115,96,94,82)))
   using(var rune=new Pen(Color.FromArgb(215,92,244,252),1.9f)){
     // Stepped square base
     g.FillRectangle(dark,x-15,y-3,30,14);
     g.FillRectangle(plinth,x-13,y-1,26,10);
     // Column shaft
     int topY=y-h;
     g.FillRectangle(dark,x-10,topY,20,h);
     g.FillRectangle(shaft,x-8,topY+2,16,h-3);
     g.FillRectangle(hi,x-7,topY+2,5,h-4);
     g.FillRectangle(sh,x+3,topY+2,5,h-4);
     // Capital or fractured broken top
     if(!broken){
       g.FillRectangle(dark,x-13,topY-7,26,10);
       g.FillRectangle(plinth,x-11,topY-5,22,6);
       g.FillRectangle(hi,x-10,topY-5,20,2);
     }else{
       Point[] jag={new Point(x-9,topY+4),new Point(x-4,topY-5),new Point(x+2,topY+1),new Point(x+8,topY-3),new Point(x+8,topY+6)};
       g.FillPolygon(shaft,jag);
     }
     // Carved glowing cyan vertical rune mark
     g.DrawLine(rune,x,topY+9,x,y-8);
     g.DrawLine(rune,x-3,topY+14,x+3,topY+18);
   }
   Oval(x-6,y-h+4,11,6,Color.FromArgb(195,86,144,46));
 }
 static void DrawMinecart(int x,int y){
   // 50-degree iron-strapped wooden ore minecart loaded with glowing crystals & coal
   Oval(x+2,y+12,42,16,Color.FromArgb(120,24,20,14));
   using(var dark=new SolidBrush(Color.FromArgb(240,46,32,20)))
   using(var wood=new SolidBrush(Color.FromArgb(245,148,96,48)))
   using(var iron=new Pen(Color.FromArgb(230,68,74,84),2.1f)){
     // Iron wheels
     foreach(int wx in new[]{x-11,x+11})Oval(wx,y+9,10,9,Color.FromArgb(240,56,60,68));
     // Cart body
     g.FillRectangle(dark,x-18,y-10,36,20);
     g.FillRectangle(wood,x-16,y-8,32,16);
     g.DrawRectangle(iron,x-16,y-8,32,16);
     g.DrawLine(iron,x-6,y-8,x-6,y+8);
     g.DrawLine(iron,x+6,y-8,x+6,y+8);
   }
   // Ore heap & glowing cyan crystal shards protruding from top
   Oval(x,y-9,28,11,Color.FromArgb(240,68,72,78));
   Oval(x-5,y-12,10,8,Color.FromArgb(245,76,226,255));
   Oval(x+6,y-11,9,7,Color.FromArgb(245,108,242,255));
   Oval(x-5,y-14,4,4,Color.FromArgb(240,224,255,255));
 }
 static void DrawMegalith(int x,int y,int h){
   // Towering weathered troll standing monolith with crimson war-rune paint
   Oval(x+4,y+10,44,16,Color.FromArgb(125,22,18,16));
   using(var dark=new SolidBrush(Color.FromArgb(240,46,44,42)))
   using(var rock=new SolidBrush(Color.FromArgb(245,126,120,112)))
   using(var hi=new SolidBrush(Color.FromArgb(145,184,178,166)))
   using(var warp=new Pen(Color.FromArgb(225,196,46,34),2.4f)){
     Point[] body={new Point(x-16,y+8),new Point(x-13,y-h+10),new Point(x-2,y-h),new Point(x+12,y-h+8),new Point(x+17,y+8)};
     g.FillPolygon(dark,body);
     Point[] inner={new Point(x-13,y+6),new Point(x-10,y-h+12),new Point(x-1,y-h+3),new Point(x+9,y-h+10),new Point(x+13,y+6)};
     g.FillPolygon(rock,inner);
     Point[] lit={new Point(x-12,y+4),new Point(x-9,y-h+13),new Point(x-2,y-h+5),new Point(x-2,y+4)};
     g.FillPolygon(hi,lit);
     // Painted tribal war-chevron rune
     g.DrawLine(warp,x-5,y-h/2-6,x+1,y-h/2-12);
     g.DrawLine(warp,x+1,y-h/2-12,x+7,y-h/2-6);
     g.DrawLine(warp,x+1,y-h/2-10,x+1,y-h/2+6);
   }
   Oval(x-4,y-h+6,14,6,Color.FromArgb(195,92,136,46));
 }
 static void DrawTimberSiege(int x,int y){
   // Heavy lashed-timber troll siege barricade & spiked wooden war-rack
   Oval(x+2,y+12,68,20,Color.FromArgb(120,22,16,12));
   using(var dark=new Pen(Color.FromArgb(238,48,28,16),8f))
   using(var log=new Pen(Color.FromArgb(245,144,92,46),5f))
   using(var hi=new Pen(Color.FromArgb(185,212,168,104),2f))
   using(var rope=new Pen(Color.FromArgb(225,198,172,118),2.6f)){
     // Crossed diagonal siege timbers
     for(int dx=-20;dx<=20;dx+=20){
       g.DrawLine(dark,x+dx-14,y+10,x+dx+12,y-18);
       g.DrawLine(log,x+dx-14,y+10,x+dx+12,y-18);
       g.DrawLine(dark,x+dx+14,y+10,x+dx-12,y-18);
       g.DrawLine(log,x+dx+14,y+10,x+dx-12,y-18);
     }
     // Heavy horizontal cross-beam
     g.DrawLine(dark,x-32,y-3,x+32,y-3);
     g.DrawLine(log,x-32,y-3,x+32,y-3);
     g.DrawLine(hi,x-30,y-5,x+30,y-5);
     // Rope lashings
     foreach(int rx in new[]{x-20,x,x+20})g.DrawLine(rope,rx-4,y-8,rx+4,y+2);
   }
 }
 static void DrawStoneStatue(int x,int y,bool flip){
   // 50-degree carved medieval royal knight stone statue on tiered square pedestal
   int dir=flip?-1:1;
   Oval(x+4,y+14,44,16,Color.FromArgb(125,28,22,16));
   using(var dark=new SolidBrush(Color.FromArgb(240,52,46,40)))
   using(var baseS=new SolidBrush(Color.FromArgb(245,168,158,138)))
   using(var bodyS=new SolidBrush(Color.FromArgb(245,198,188,166)))
   using(var hi=new SolidBrush(Color.FromArgb(165,240,232,212)))
   using(var gold=new SolidBrush(Color.FromArgb(235,218,174,78))){
     // Tiered stone plinth
     g.FillRectangle(dark,x-18,y-2,36,16);
     g.FillRectangle(baseS,x-16,y,32,12);
     g.FillRectangle(hi,x-15,y,30,4);
     // Knight torso & cape
     g.FillRectangle(dark,x-12,y-28,24,28);
     g.FillRectangle(bodyS,x-10,y-26,20,25);
     g.FillRectangle(hi,x-9,y-25,7,23);
     // Carved helm & crest
     Oval(x,y-34,18,16,Color.FromArgb(240,52,46,40));
     Oval(x,y-34,14,12,Color.FromArgb(245,204,194,174));
     g.FillRectangle(gold,x-2,y-43,4,8);
     // Heraldic shield & raised sword
     g.FillRectangle(dark,x+dir*8-7,y-22,14,18);
     g.FillRectangle(baseS,x+dir*8-5,y-20,10,14);
     g.FillRectangle(gold,x+dir*8-2,y-17,4,8);
     using(var sw=new Pen(Color.FromArgb(240,224,218,202),3f))g.DrawLine(sw,x-dir*10,y-16,x-dir*12,y-44);
   }
 }
 static void DrawBrazier(int x,int y){
   // 50-degree ornate wrought-iron fire brazier bowl with glowing embers (live flame in LandscapeLife)
   Oval(x+2,y+9,32,12,Color.FromArgb(125,24,18,14));
   using(var iron=new SolidBrush(Color.FromArgb(242,48,46,52)))
   using(var rim=new SolidBrush(Color.FromArgb(245,92,88,96)))
   using(var gold=new Pen(Color.FromArgb(225,212,164,68),1.8f)){
     g.FillRectangle(iron,x-10,y,4,10);
     g.FillRectangle(iron,x+6,y,4,10);
     g.FillRectangle(iron,x-2,y+2,4,10);
     Oval(x,y-2,28,14,Color.FromArgb(245,44,42,48));
     Oval(x,y-5,24,10,Color.FromArgb(245,86,82,90));
     g.DrawEllipse(gold,x-12,y-10,24,10);
   }
   Oval(x,y-5,18,7,Color.FromArgb(245,212,68,22));
   Oval(x,y-6,12,4,Color.FromArgb(245,255,188,66));
 }
 static void DrawRoyalPlaza(int cx,int cy){
   // Grand inlaid golden-sandstone royal courtyard plaza right before the Stage 15 citadel gate
   Oval(cx,cy+4,264,132,Color.FromArgb(105,68,48,30));
   Oval(cx,cy,254,124,Color.FromArgb(165,186,158,118));
   Oval(cx,cy,232,110,Color.FromArgb(185,204,176,134));
   using(var mortar=new Pen(Color.FromArgb(140,86,62,38),2f))
   using(var goldRing=new Pen(Color.FromArgb(175,232,192,98),3f)){
     g.DrawEllipse(mortar,cx-124,cy-60,248,120);
     g.DrawEllipse(goldRing,cx-86,cy-42,172,84);
     g.DrawEllipse(mortar,cx-44,cy-22,88,44);
     for(int i=0;i<12;i++){
       double a=i*Math.PI/6;
       g.DrawLine(mortar,cx+(float)(Math.Cos(a)*44),cy+(float)(Math.Sin(a)*22),cx+(float)(Math.Cos(a)*122),cy+(float)(Math.Sin(a)*59));
     }
   }
 }
 static void DrawBollards(){
   // Weathered wooden roadside guide posts beside bridge approaches and village road curves
   if(bridges!=null){
     foreach(int bx in bridges){
       int by=(int)Bend(bx);
       foreach(int sx in new[]{bx-68,bx+68})foreach(int sy in new[]{by-104,by+96}){
         if(sx<24||sx>W-24||sy<36||sy>H-36)continue;
         Oval(sx+2,sy+5,11,5,Color.FromArgb(115,24,20,12));
         using(var dark=new SolidBrush(Color.FromArgb(235,54,32,16)))
         using(var wood=new SolidBrush(Color.FromArgb(245,158,104,52))){
           g.FillRectangle(dark,sx-4,sy-10,8,15);
           g.FillRectangle(wood,sx-2,sy-9,5,13);
         }
         Oval(sx,sy-10,7,4,Color.FromArgb(240,224,186,120));
       }
     }
   }
 }
 static void PaintStageGround(){
   if(stage==1){
     // Complete Lumberjack Storytelling Clearing: cabin + chopped stumps with axe + woodchips + crates + footpath
     DirtPatch(785,180,195,88);
     DirtPatch(245,1245,165,78);
     Footpath(785,205,765,260,18);
     Footpath(645,195,745,185,16);
     Footpath(245,1235,445,1265,18);
     for(int k=0;k<32;k++){
       int sx=705+Rand(210),sy=150+Rand(82);
       Oval(sx,sy,5+Rand(5),3+Rand(3),Color.FromArgb(185,226,188,118));
     }
     DrawChoppedStump(725,212,true);
     DrawChoppedStump(865,152,false);
     DrawChoppedStump(685,154,false);
     DrawSupplyCrates(855,232);
     DrawWaterBuckets(186,1275);
     DrawSupplyCrates(312,1265);
   }else if(stage==2){
     // Eerie pale cobweb ground veils, spider-egg cocoons & muddy forest puddles
     DrawPuddle(210,640,36,18);DrawPuddle(760,655,34,16);
     int[][] nests={new[]{725,215},new[]{240,1225},new[]{795,1230}};
     using(var web=new Pen(Color.FromArgb(115,228,236,238),1.4f)){
       foreach(var n in nests){
         for(int a=0;a<7;a++){
           double ang=a*Math.PI/3.5;
           g.DrawLine(web,n[0],n[1],n[0]+(float)(Math.Cos(ang)*62),n[1]+(float)(Math.Sin(ang)*42));
         }
         g.DrawEllipse(web,n[0]-36,n[1]-22,72,44);
         g.DrawEllipse(web,n[0]-20,n[1]-12,40,24);
         for(int e=0;e<3;e++){
           int ex=n[0]-18+e*17,ey=n[1]+16+(e%2)*8;
           Oval(ex,ey+2,15,10,Color.FromArgb(110,36,42,38));
           Oval(ex,ey,13,11,Color.FromArgb(220,236,242,232));
           Oval(ex-2,ey-2,6,5,Color.FromArgb(200,255,255,250));
         }
       }
     }
   }else if(stage==3){
     // Trampled goblin warcamp dirt clearings + supply crates + muddy road puddles
     DirtPatch(525,215,185,84);
     DirtPatch(795,1255,215,115);
     Footpath(525,245,615,330,18);
     Footpath(685,1260,565,1265,20);
     DrawSupplyCrates(462,232);
     DrawSupplyCrates(715,1220);
     DrawPuddle(185,480,32,16);
   }else if(stage==4){
     // Creekside village footpaths, buckets by well, crates by cabin, chopped stump & waterwheel sluice pier
     Footpath(336,225,355,330,18);
     Footpath(390,235,455,255,15);
     Footpath(735,235,735,330,17);
     DrawWaterBuckets(422,265);
     DrawSupplyCrates(770,1085);
     DrawChoppedStump(875,1155,true);
     DrawFeedingTrough(255,1135);
     int wx=755,wy=(int)Bend(wx)-48;
     DirtPatch(wx,wy-14,104,48);
     using(var dark=new SolidBrush(Color.FromArgb(205,64,38,20)))
     using(var wood=new SolidBrush(Color.FromArgb(228,166,104,54)))
     using(var hi=new Pen(Color.FromArgb(145,240,206,144),1.4f)){
       g.FillRectangle(dark,wx-36,wy-12,72,26);
       for(int p=0;p<4;p++){
         int py=wy-10+p*6;
         g.FillRectangle(wood,wx-34,py,68,5);
         g.DrawLine(hi,wx-32,py+1,wx+32,py+1);
       }
     }
     for(int i=-1;i<=1;i+=2){
       int px=wx+i*30;
       Oval(px,wy+14,14,10,Color.FromArgb(190,62,38,20));
       Oval(px,wy+12,10,7,Color.FromArgb(220,186,132,74));
     }
   }else if(stage==5){
     DrawWaterBuckets(168,1195);
     DrawSupplyCrates(748,1055);
   }else if(stage==6){
     // Packed-earth haul path, wooden railway sleepers & mine supply crates
     DirtPatch(522,255,155,75);
     DirtPatch(821,1258,155,78);
     DirtPatch(254,1235,112,68);
     MineRails(545,255,598,336);
     DrawSupplyCrates(758,1245);
     DrawChoppedStump(895,1225,true);
     int[][] stones={new[]{515,490,24},new[]{536,515,18},new[]{485,680,22},new[]{545,760,26},new[]{505,945,20},new[]{320,620,24},new[]{740,560,22}};
     foreach(var st in stones){
       Oval(st[0],st[1]+2,st[2]+5,st[2]/2+4,Color.FromArgb(115,62,56,44));
       Oval(st[0],st[1],st[2],st[2]/2+1,Color.FromArgb(175,162,154,132));
       Oval(st[0]-2,st[1]-2,st[2]/2,st[2]/4+1,Color.FromArgb(115,212,206,184));
     }
   }else if(stage==7){
     // Wolf-den dirt hollow with bleached bones, muddy pawprints & hunter cabin woodyard
     DirtPatch(368,398,92,48);
     DirtPatch(817,1250,145,72);
     DrawChoppedStump(865,1275,true);
     DrawSupplyCrates(762,1235);
     DrawPuddle(515,460,34,16);
     using(var bone=new Pen(Color.FromArgb(215,236,228,206),3.0f)){
       int[][] bones={new[]{342,395,362,402},new[]{374,408,394,398},new[]{354,416,372,421},new[]{705,402,724,412}};
       foreach(var bn in bones){
         g.DrawLine(bone,bn[0],bn[1],bn[2],bn[3]);
         Oval(bn[0],bn[1],5,5,Color.FromArgb(215,236,228,206));
         Oval(bn[2],bn[3],5,5,Color.FromArgb(215,236,228,206));
       }
     }
     for(int k=0;k<6;k++){
       int px=388+k*13,py=424+k*15+(k%2)*5;
       Oval(px,py,7,5,Color.FromArgb(95,78,56,34));
       Oval(px+4,py-4,3,3,Color.FromArgb(95,78,56,34));
       Oval(px+6,py,3,3,Color.FromArgb(95,78,56,34));
     }
   }else if(stage==8){
     // Complete Village & Pasture Storytelling: ploughed farmland, feeding troughs, crates, water buckets & pumpkins
     int fx=484,fy=252;
     for(int row=0;row<4;row++){
       int ry=fy+12+row*19;
       for(int seg=0;seg<7;seg++){
         int sx=fx+14+seg*24+(row%2)*5;
         Oval(sx,ry+2,34,17,Color.FromArgb(135,88,58,30));
         Oval(sx,ry,30,13,Color.FromArgb(185,152,106,56));
         Oval(sx-2,ry-2,22,7,Color.FromArgb(110,206,164,102));
       }
       for(int col=0;col<6;col++){
         int cx=fx+20+col*27+(row%2)*7;
         Oval(cx,ry-2,17,11,Color.FromArgb(205,58,118,36));
         Oval(cx-2,ry-5,11,7,Color.FromArgb(225,172,216,74));
         if((col+row)%2==0)Oval(cx+3,ry-6,6,6,Color.FromArgb(235,244,204,76));
       }
     }
     // Pasture hay feeding troughs & barn crates
     DrawFeedingTrough(540,368);
     DrawFeedingTrough(642,368);
     DrawSupplyCrates(735,235);
     // Organic curved orange pumpkin patch beside the lower village cottage & well
     int px=146,py=1136;
     for(int r=0;r<3;r++){
       int ry=py+16+r*22;
       for(int s=0;s<5;s++){
         int sx=px+20+s*26+(r%2)*6;
         Oval(sx,ry+2,36,18,Color.FromArgb(125,84,56,30));
         Oval(sx,ry,32,14,Color.FromArgb(175,146,102,54));
       }
     }
     int[][] pumpkins={new[]{168,1152},new[]{212,1148},new[]{256,1154},new[]{188,1176},new[]{236,1174},new[]{168,1196},new[]{218,1198},new[]{262,1193}};
     foreach(var pk in pumpkins){
       Oval(pk[0]-6,pk[1]+3,18,10,Color.FromArgb(195,56,116,38));
       Oval(pk[0]+7,pk[1]-1,14,9,Color.FromArgb(185,84,148,48));
       Oval(pk[0],pk[1]+3,20,12,Color.FromArgb(120,46,26,12));
       Oval(pk[0],pk[1],18,14,Color.FromArgb(245,226,112,26));
       Oval(pk[0]-2,pk[1]-2,9,7,Color.FromArgb(230,255,172,56));
       Oval(pk[0],pk[1]-6,4,5,Color.FromArgb(235,66,114,34));
     }
     DrawWaterBuckets(215,1292);
     DrawSupplyCrates(375,1295);
     Footpath(308,1298,450,1304,18);
     Footpath(220,1282,275,1282,14);
     Footpath(375,242,485,280,16);
   }else if(stage==9){
     // Damp dark mossy mud fringes around toxic swamp pools + muddy road puddles
     Oval(725,196,165,98,Color.FromArgb(72,42,66,38));
     Oval(685,1180,148,86,Color.FromArgb(72,42,66,38));
     DrawPuddle(420,860,38,18);DrawPuddle(660,820,36,18);
   }else if(stage==10){
     // Carved ancient stone ritual circle, glowing cyan rune ring & flanking ancient stone pillars
     using(var stoneRing=new Pen(Color.FromArgb(125,112,108,92),6))
     using(var glow=new Pen(Color.FromArgb(95,96,240,248),2.2f)){
       int ax=354,ay=196,ar=104;
       g.DrawEllipse(stoneRing,ax-ar,ay-ar*6/10,ar*2,ar*12/10);
       g.DrawEllipse(glow,ax-ar+6,ay-ar*6/10+4,(ar-6)*2,(ar*6/10-4)*2);
     }
     DrawStonePillar(268,216,44,false);
     DrawStonePillar(444,216,40,true);
     DrawStonePillar(375,1195,46,false);
     DrawStonePillar(665,1195,42,true);
     DrawStonePillar(625,212,38,false);
   }else if(stage==11){
     // Extended dual mine-shaft dirt clearings, long iron railway tracks, parked ore minecarts & supply crates
     DirtPatch(701,250,175,86);
     DirtPatch(266,1300,165,78);
     MineRails(724,244,792,385);
     MineRails(288,1298,420,1348);
     DrawMinecart(770,342);
     DrawMinecart(386,1334);
     DrawSupplyCrates(625,242);
     DrawSupplyCrates(355,1275);
   }else if(stage==12){
     // Soft silver-blue moonbeams filtering through the midnight canopy + dark puddles
     DrawPuddle(355,595,36,18);
     int[][] beams={new[]{310,380,165},new[]{690,620,180},new[]{360,960,155},new[]{740,1120,160}};
     foreach(var bm in beams){
       Oval(bm[0],bm[1],bm[2],bm[2]*6/10,Color.FromArgb(30,156,216,255));
       Oval(bm[0],bm[1],bm[2]*6/10,bm[2]*35/100,Color.FromArgb(26,210,240,255));
     }
   }else if(stage==13){
     // Royal outskirts village garden, pasture feeding trough, buckets, crates & footpaths
     int gx=165,gy=1305;
     for(int r=0;r<2;r++){
       int ry=gy+r*22;
       for(int s=0;s<4;s++){
         int sx=gx+s*26;
         Oval(sx,ry+2,32,16,Color.FromArgb(120,84,56,30));
         Oval(sx,ry,28,12,Color.FromArgb(170,146,102,54));
         Oval(sx,ry-2,14,10,Color.FromArgb(220,224,114,28));
       }
     }
     DrawFeedingTrough(655,315);
     DrawWaterBuckets(302,1282);
     DrawSupplyCrates(745,1275);
     Footpath(240,1245,455,1275,18);
     Footpath(340,225,515,255,16);
     Footpath(710,225,535,255,16);
   }else if(stage==14){
     // Scorched warcamp earth, megalithic troll stones, giant timber siege barricades & crates
     DirtPatch(340,205,165,78);
     DirtPatch(705,205,165,78);
     DirtPatch(255,1255,185,95);
     DirtPatch(795,1255,185,95);
     DrawMegalith(435,212,52);
     DrawMegalith(612,212,48);
     DrawTimberSiege(335,268);
     DrawTimberSiege(715,268);
     DrawTimberSiege(405,1250);
     DrawTimberSiege(640,1250);
     DrawSupplyCrates(295,248);
     DrawSupplyCrates(760,248);
     DrawPuddle(360,550,36,16);
   }else if(stage==15){
     // Grand twilight royal stone plaza, twin knight stone statues, ornate fire braziers & sandstone pavers
     DrawRoyalPlaza(520,1212);
     DirtPatch(240,1245,175,92);
     DirtPatch(810,1245,175,92);
     DrawStoneStatue(398,1235,false);
     DrawStoneStatue(642,1235,true);
     DrawBrazier(432,1282);
     DrawBrazier(608,1282);
     DrawBrazier(360,225);
     DrawBrazier(690,225);
     DrawSupplyCrates(290,1265);
     DrawSupplyCrates(765,1265);
     int[][] slabs={new[]{370,1285,36},new[]{635,1285,36},new[]{365,245,32},new[]{685,245,32}};
     foreach(var sl in slabs){
       Oval(sl[0],sl[1]+2,sl[2]+4,sl[2]/2+4,Color.FromArgb(95,58,46,36));
       Oval(sl[0],sl[1],sl[2],sl[2]/2+1,Color.FromArgb(145,172,158,134));
       Oval(sl[0]-2,sl[1]-2,sl[2]/2,sl[2]/4+1,Color.FromArgb(105,218,204,174));
     }
   }
 }
 static void Detail(){
   // Riverbed pebbles & floating lily pads for river stages
   if(river>0){
     for(int i=0;i<160;i++){
       int x=18+Rand(W-36);
       if(bridges.Any(b=>Math.Abs(x-b)<86))continue;
       int ry=(int)Bend(x)+Rand(84)-42;
       int w=6+Rand(9);
       Oval(x,ry,w,w*2/3,Color.FromArgb(62,18,64,74));
       Oval(x-1,ry-1,w/2+1,w/3+1,Color.FromArgb(48,145,212,216));
     }
     for(int i=0;i<18;i++){
       int x=42+Rand(W-84);
       if(bridges.Any(b=>Math.Abs(x-b)<96))continue;
       int side=Rand(2)==0?-1:1;
       int ly=(int)Bend(x)+side*(28+Rand(14));
       int sz=13+Rand(9);
       Oval(x,ly+2,sz+2,sz*2/3+2,Color.FromArgb(90,14,48,46));
       Oval(x,ly,sz,sz*2/3,Color.FromArgb(215,62,148,66));
       Oval(x-2,ly-1,sz/2,sz/3,Color.FromArgb(165,126,204,88));
       if(Rand(3)==0){
         Oval(x+2,ly-2,6,5,Color.FromArgb(235,255,196,216));
         Oval(x+2,ly-2,3,2,Color.FromArgb(245,255,232,120));
       }
     }
   }
   for(int i=0;i<5800;i++){
     int x=Rand(W),y=Rand(H);float d=distance[y*W+x];
     if(river>0&&Math.Abs(y-Bend(x))<62)continue;
     if(d<46){
       if(Rand(5)>0&&d<29)continue;
       int w=Rand(6)+2;
       Oval(x,y+1,w+2,w/2+2,Color.FromArgb(100,89,52,28));
       Oval(x,y,w,w/2+1,Color.FromArgb(155,255,227,166));continue;
     }
     // Comic grass tufts creeping organically over the road edge
     if(d>=46&&d<56&&Rand(3)==0){
       using(var pen=new Pen(Color.FromArgb(155,46,78,24),2.1f))
       using(var tip=new Pen(Color.FromArgb(185,156,206,74),1.4f)){
         for(int j=0;j<3;j++){
           int a=x+Rand(11)-5,b=y+Rand(9)-4;
           g.DrawLine(pen,a,b,a+Rand(7)-3,b-4-Rand(5));
           g.DrawLine(tip,a,b-1,a+Rand(5)-2,b-3-Rand(4));
         }
       }
       continue;
     }
     if(Rand(5)!=0)continue;
     // Keep tower build zones completely clean of flowers, pebbles, and grass tufts
     bool nearSlot=false;
     for(int si=0;si<slots.Count;si++){
       int sdx=x-slots[si].X,sdy=y-slots[si].Y;
       if(sdx*sdx+sdy*sdy<64*64){nearSlot=true;break;}
     }
     if(nearSlot)continue;
     bool flower=Rand(25)==0;
     for(int j=0;j<(flower?6:2);j++){
       int a=x+Rand(23)-11,b=y+Rand(13)-6;
       using(var pen=new Pen(Color.FromArgb(115,40,57,23),2))g.DrawLine(pen,a-2,b+1,a+3,b);
       using(var pen=new Pen(Color.FromArgb(125,218,224,106),1.35f))g.DrawLine(pen,a,b,a+Rand(7)-3,b-2-Rand(5));
       if(flower)Oval(a,b-4,3+Rand(3),3,Color.FromArgb(225,255,187+Rand(68),Rand(2)==0?91:220));
     }
   }
 }
 static void Bridge(int x){
   int y=(int)Bend(x);var saved=g.Save();
   // Deep water shadow under bridge
   using(var shadow=new SolidBrush(Color.FromArgb(120,12,26,28)))g.FillRectangle(shadow,x-68,y-76,142,166);
   // Stone masonry abutments anchoring both bridge ends into the banks
   foreach(int endY in new[]{y-94,y+74}){
     using(var dark=new SolidBrush(Color.FromArgb(220,66,58,52)))
     using(var stone=new SolidBrush(Color.FromArgb(235,154,148,136)))
     using(var hi=new SolidBrush(Color.FromArgb(150,214,208,194))){
       g.FillRectangle(dark,x-66,endY,132,20);
       for(int b=0;b<5;b++){
         int bx=x-63+b*26;
         g.FillRectangle(stone,bx,endY+2,23,15);
         g.FillRectangle(hi,bx+2,endY+3,18,5);
       }
     }
   }
   for(int i=0;i<14;i++){
     int a=x-61+Rand(4),b=y-83+12*i;
     using(var dark=new SolidBrush(Color.FromArgb(215,62,34,18)))g.FillRectangle(dark,a-1,b-1,123,12);
     using(var plank=new SolidBrush(Color.FromArgb(169+Rand(28),101+Rand(20),54)))g.FillRectangle(plank,a,b,121,10);
     using(var hi=new Pen(Color.FromArgb(135,244,210,152),1.2f))g.DrawLine(hi,a+2,b+1,a+118,b+1);
     using(var pen=new Pen(Color.FromArgb(130,96,52,28),1.4f))for(int j=0;j<4;j++){
       int u=a+Rand(84),v=b+Rand(6)+2;g.DrawLine(pen,u,v,u+30,v);
     }
     foreach(int sign in new[]{-1,1})Oval(x+sign*48,b+5,4,4,Color.FromArgb(83,46,28));
   }
   foreach(int sign in new[]{-1,1}){
     int u=x+sign*56;
     using(var pen=new Pen(Color.FromArgb(72,38,18),10))g.DrawLine(pen,u,y-92,u,y+78);
     using(var pen=new Pen(Color.FromArgb(224,164,84),4))g.DrawLine(pen,u-1,y-92,u-1,y+78);
     for(int i=-1;i<=1;i++){
       int v=y+i*76;g.FillRectangle(Brushes.SaddleBrown,u-8,v-12,16,19);
       Oval(u,v-12,21,15,Color.FromArgb(79,49,27));Oval(u,v-13,16,10,Color.FromArgb(246,198,119));Oval(u,v-13,8,5,Color.Sienna);
     }
   }
   g.Restore(saved);
 }
 static int Clamp(int v){return v<0?0:v>255?255:v;}
 static void DrawTopRampart(){
   // No top ramparts (zero similarity to top-wall citadel layouts).
   // Stage 14 gets grounded jagged timber palisade wings flanking the bottom bastion gatehouse.
   if(stage!=14)return;
   int y1=1364;
   foreach(var seg in new[]{new[]{278,420},new[]{620,762}}){
     using(var sh=new SolidBrush(Color.FromArgb(120,18,12,10)))g.FillRectangle(sh,seg[0],y1-4,seg[1]-seg[0],14);
     for(int x=seg[0];x<seg[1];x+=18){
       int h=44+Rand(14),topY=y1-h;
       using(var dark=new SolidBrush(Color.FromArgb(238,46,28,16)))
       using(var log=new SolidBrush(Color.FromArgb(245,118+Rand(30),72+Rand(20),38+Rand(12))))
       using(var tip=new SolidBrush(Color.FromArgb(235,214,172,114))){
         g.FillRectangle(dark,x-1,topY,18,h);
         g.FillRectangle(log,x+1,topY+2,14,h-4);
         g.FillPolygon(tip,new[]{new Point(x+1,topY+3),new Point(x+8,topY-9),new Point(x+15,topY+3)});
       }
     }
     using(var beam=new SolidBrush(Color.FromArgb(240,86,52,28)))g.FillRectangle(beam,seg[0],y1-22,seg[1]-seg[0],10);
   }
 }
 static void Stamp(int id,int x,int y,int rawWidth){
   bool flip=rawWidth<0;int width=Math.Abs(rawWidth);
   Bitmap sheet;Rectangle src;
   if(id==12){
     sheet=castleTop;
     src=new Rectangle(0,0,castleTop.Width,castleTop.Height);
   }else if(id==32){
     sheet=castleSouth;
     src=new Rectangle(0,0,castleSouth.Width,castleSouth.Height);
   }else if(id>=16&&id<=19){
     sheet=buildingsTop;
     int idx=id-16,u=idx%2,v=idx/2,half=buildingsTop.Width/2;
     src=new Rectangle(u*half+6,v*half+6,half-12,half-12);
   }else{
     sheet=id<16?props:village;int n=id%16;
     int[] xs={0,325,635,942,1254},ys={0,334,629,918,1254};
     int u=n%4,v=n/4;
     src=id<16?new Rectangle(u*192+2,v*192+2,188,188):Rectangle.FromLTRB(xs[u]+3,ys[v]+3,xs[u+1]-3,ys[v+1]-3);
   }
   int h=width*src.Height/src.Width;
   // Foreshorten wooden fences slightly so their posts match the 50-degree oblique barn/windmill view
   if(id==20)h=(int)(h*.72);
   if(width>32)for(int j=1;j<=4;j++)Oval(x,y+h*36/100,width*(68+j*7)/100,h*(12+j*5)/100,Color.FromArgb(38,26,34,16));
   if(flip){
     var saved=g.Save();
     g.TranslateTransform(x,y);g.ScaleTransform(-1,1);
     g.DrawImage(sheet,new Rectangle(-width/2,-h/2,width,h),src,GraphicsUnit.Pixel);
     g.Restore(saved);
   }else{
     g.DrawImage(sheet,new Rectangle(x-width/2,y-h/2,width,h),src,GraphicsUnit.Pixel);
   }
   // Ground-blending comic grass tufts at base of large structures & rocks
   if(width>=110){
     using(var pen=new Pen(Color.FromArgb(140,48,78,24),2f))
     using(var hi=new Pen(Color.FromArgb(150,152,198,68),1.3f)){
       int by=y+h*38/100;
       for(int k=-2;k<=2;k++){
         int bx=x+k*(width/6)+Rand(9)-4;
         g.DrawLine(pen,bx,by+2,bx+Rand(7)-3,by-5-Rand(4));
         g.DrawLine(hi,bx+1,by+1,bx+Rand(5)-2,by-4-Rand(4));
       }
     }
   }
 }
 static void Draw(int s){
   stage=s;rng=new Random(573+s);
   var lines=File.ReadAllLines("build/scene"+s+".txt");
   bool painted=s==5;
   string file=painted?"maps/twin-fork-bridges/map.png":"maps/twin-fork-bridges/meadow.jpg";
   distance=Enumerable.Repeat(200f,W*H).ToArray();
   slots.Clear();
   foreach(var line in lines){
     var p=line.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries);
     var a=p.Skip(1).Select(int.Parse).ToArray();
     if(p[0]=="map"){river=a[1];bridges=a.Skip(2).ToArray();}
     if(p[0]=="path")for(int j=2;j<a.Length;j+=2)Segment(a[j-2],a[j-1],a[j],a[j+1]);
     if(p[0]=="slot")slots.Add(new Point(a[0],a[1]));
   }
   using(var canvas=new Bitmap(W,H)){
     using(var image=new Bitmap("assets/resources/"+file))using(var draw=Graphics.FromImage(canvas))draw.DrawImage(image,0,0,W,H);
     Paint(canvas,painted);
     using(g=Graphics.FromImage(canvas)){
       g.SmoothingMode=SmoothingMode.AntiAlias;g.InterpolationMode=InterpolationMode.HighQualityBicubic;
       if(!painted){Detail();PaintStageGround();DrawTopRampart();DrawBollards();foreach(int x in bridges)Bridge(x);}
       else{PaintStageGround();}
       foreach(string line in lines){
         var a=line.Split(' ');
         if(a[0]=="waterfall")DrawWaterfallBase(int.Parse(a[1]),int.Parse(a[2]),int.Parse(a[3]));
         if(a[0]=="rrock"&&!painted)DrawRiverBoulder(int.Parse(a[1]),int.Parse(a[2]),int.Parse(a[3]));
       }
       foreach(string line in lines){
         var a=line.Split(' ');
         if(a[0]=="prop")Stamp(int.Parse(a[1]),int.Parse(a[2]),int.Parse(a[3]),int.Parse(a[4]));
         if(a[0]=="clothesline")DrawClotheslinePosts(int.Parse(a[1]),int.Parse(a[2]),int.Parse(a[3]));
         if(a[0]=="sign")DrawSignpost(int.Parse(a[1]),int.Parse(a[2]));
       }
     }
     using(var dst=new Bitmap(canvas,842,1195)){
       var codec=ImageCodecInfo.GetImageEncoders().First(e=>e.MimeType=="image/jpeg");
       var pars=new EncoderParameters(1);pars.Param[0]=new EncoderParameter(Encoder.Quality,80L);
       dst.Save("assets/resources/art/land-"+s+".jpg",codec,pars);
     }
   }
 }
 static void Main(){
   using(var animals=new Bitmap("tools/pasture.png"))using(var outSheet=new Bitmap(384,384)){
     using(var draw=Graphics.FromImage(outSheet)){
       draw.InterpolationMode=InterpolationMode.HighQualityBicubic;
       int[] ys={0,320,618,931,1254};
       for(int i=0;i<16;i++){
         int x=i%4,y=i/4;
         draw.DrawImage(animals,new Rectangle(96*x,96*y,96,96),new Rectangle(x*313+3,ys[y]+2,307,ys[y+1]-ys[y]-4),GraphicsUnit.Pixel);
       }
     }
     outSheet.Save("assets/resources/art/pasture.png",ImageFormat.Png);
   }
   for(int i=1;i<=15;i++)Draw(i);
 }
}
