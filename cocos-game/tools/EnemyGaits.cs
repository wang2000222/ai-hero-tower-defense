// Offline cutout rig. Source coordinates: 320 x 384, foot contact at y=352.
// Build from cocos-game with node tools/build-gaits.cjs.
using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Linq;
using P=System.Drawing.PointF;

class EnemyGaits {
    static Graphics g;
    static Bitmap art;
    static int role;
    static float t, stride;
    static readonly Color ink=Color.FromArgb(30,18,22);
    static float Sin(float phase){return (float)Math.Sin(phase*Math.PI*2);}
    static float Cos(float phase){return Sin(phase+.25f);}
    static float Wave(float p){return (float)Math.Sin(Math.PI*p);}
    static Color C(int rgb){return Color.FromArgb(255,(rgb>>16)&255,(rgb>>8)&255,rgb&255);}
    static Color Hue(Color c,float amount){
        return Color.FromArgb(Math.Min(255,(int)(c.R*amount)),Math.Min(255,(int)(c.G*amount)),Math.Min(255,(int)(c.B*amount)));
    }
    static P V(float x,float y){return new P(x,y);}
    static P Add(P a,float x,float y){return V(a.X+x,a.Y+y);}
    static P Mid(P a,P b,float k){return V(a.X+(b.X-a.X)*k,a.Y+(b.Y-a.Y)*k);}
    static void Oval(P p,float rx,float ry,Color color){
        using(var b=new SolidBrush(color))g.FillEllipse(b,p.X-rx,p.Y-ry,2*rx,2*ry);
    }
    static void Stroke(P a,P b,float w,Color c){
        using(var pen=new Pen(c,w)){pen.StartCap=pen.EndCap=LineCap.Round;g.DrawLine(pen,a,b);}
    }
    static void Bone(P a,P b,float w,Color c){
        Stroke(a,b,w+4,ink);Stroke(a,b,w,Hue(c,.64f));
        Stroke(Add(a,-w*.1f,-1),Add(b,-w*.1f,-1),w*.72f,c);
        Stroke(Add(a,-w*.25f,-2),Add(Mid(a,b,.81f),-w*.25f,-2),w*.15f,Hue(c,1.32f));
    }
    static void Poly(Color c,params P[] p){using(var b=new SolidBrush(c))g.FillPolygon(b,p);}
    // Draw only the source material assigned to a bone, rotating around its joint.
    static void Part(P pivot,P target,float angle,params int[] coords){
        var save=g.Save();
        g.TranslateTransform(target.X,target.Y);g.RotateTransform(angle);g.TranslateTransform(-pivot.X,-pivot.Y);
        var p=new Point[coords.Length/2];
        for(int i=0;i<p.Length;i++)p[i]=new Point(coords[i*2],coords[i*2+1]);
        using(var path=new GraphicsPath()){
            path.AddPolygon(p);g.SetClip(path,CombineMode.Intersect);
            g.DrawImage(art,new Rectangle(0,0,320,384),0,0,320,384,GraphicsUnit.Pixel);
        }
        g.Restore(save);
    }
    // During stance the foot moves backwards exactly the distance travelled by the root.
    static P Contact(float p,float stance,float lift){
        p-=(float)Math.Floor(p);
        if(p<stance)return V((p-stance/2)*stride,0);
        float f=(p-stance)/(1-stance);
        return V(stride*(stance*.5f-f*f*(3-2*f)*stance),-lift*Wave(f));
    }
    // Two-link IK with a preferred bend side. The foot is the end constraint.
    static P Knee(P hip,P ankle,float length,float side){
        float x=ankle.X-hip.X,y=ankle.Y-hip.Y,d=Math.Max(1,(float)Math.Sqrt(x*x+y*y));
        float bend=(float)Math.Sqrt(Math.Max(12,length*length-d*d*.25f));
        return Add(Mid(hip,ankle,.5f),-side*y/d*bend,side*x/d*bend);
    }
    class Walker {
        public int[] body,shoe;
        public int x,y,bootX,bootY,sole,cloth,leather;
        public float width,lift,bob,stance;
        public Walker(int x,int y,int bx,int by,int bottom,int cloth,int leather,float width,float lift,float bob,float stance,int[] body,int[] shoe){
            this.x=x;this.y=y;bootX=bx;bootY=by;sole=bottom;this.cloth=cloth;this.leather=leather;
            this.width=width;this.lift=lift;this.bob=bob;this.stance=stance;this.body=body;this.shoe=shoe;
        }
    }
    static Walker Rig(){
        switch(role){
        case 2:return new Walker(155,302,107,330,352,0x757235,0x6b4037,27,17,4,.55f,
            new[]{0,0,320,0,320,300,244,315,230,343,161,350,147,323,115,315,106,297,60,324,0,320},
            new[]{57,325,118,321,124,356,59,357});
        case 3:return new Walker(195,250,113,315,345,0x98a52f,0x85472e,31,32,9,.42f,
            new[]{0,0,320,0,320,267,271,255,245,241,231,263,212,259,194,278,184,274,175,291,161,257,145,252,110,267,94,253,114,281,122,299,111,319,104,316,108,302,60,273,0,257},
            new[]{69,314,104,319,126,319,127,340,93,351,69,347});
        case 4:return new Walker(169,302,132,333,351,0x766238,0x633a29,23,14,4,.56f,
            new[]{0,0,320,0,320,310,244,326,215,310,186,322,169,331,159,346,143,323,140,301,109,297,107,347,76,354,0,350},
            new[]{94,331,117,324,140,325,143,356,92,357});
        case 5:return new Walker(164,284,111,321,352,0x8a8438,0x6f4131,38,21,8,.54f,
            new[]{0,0,320,0,320,304,251,313,212,318,201,318,190,333,182,348,150,343,145,299,116,278,100,295,91,320,51,319,0,290},
            new[]{60,328,89,318,94,307,133,313,140,336,134,357,60,357});
        case 9:return new Walker(180,292,141,326,344,0x916a4a,0x74452e,22,14,4,.56f,
            new[]{0,0,320,0,320,332,272,327,253,310,236,316,219,303,202,325,188,336,163,320,158,310,128,316,102,319,96,347,72,350,0,311},
            new[]{118,324,135,317,156,320,166,346,116,351});
        case 10:return new Walker(173,266,92,306,343,0x6c762c,0x68371f,33,28,8,.44f,
            new[]{0,0,320,0,320,272,254,281,221,285,208,278,193,310,180,298,170,310,150,292,134,303,119,274,99,266,70,274,0,263},
            new[]{42,301,60,288,91,296,112,308,111,338,89,346,48,327});
        case 11:return new Walker(172,232,79,306,336,0x503449,0x523036,27,40,12,.36f,
            new[]{0,0,320,0,320,273,251,266,233,290,186,327,180,321,212,273,187,270,168,286,154,253,125,255,117,233,88,226,61,231,0,330},
            new[]{40,312,69,300,91,303,104,326,53,341,38,333});
        case 12:return new Walker(161,260,116,315,345,0x939735,0x805034,35,19,6,.56f,
            new[]{0,0,320,0,320,314,241,306,234,277,201,275,181,316,143,292,135,302,117,256,77,253,68,332,0,332},
            new[]{72,318,95,310,99,300,137,299,147,336,127,349,77,348});
        case 13:return new Walker(164,246,128,297,321,0x69762a,0x656024,43,23,10,.54f,
            new[]{0,0,320,0,320,269,279,286,253,339,164,344,164,303,196,259,173,277,159,299,142,242,111,238,98,253,95,301,80,326,0,332},
            new[]{82,304,116,291,144,292,163,310,154,325,82,326});
        case 14:return new Walker(158,236,93,304,338,0x916323,0xc58214,35,23,5,.54f,
            new[]{0,0,320,0,320,327,268,322,207,261,190,275,156,292,147,266,118,242,103,241,62,274,50,311,0,310},
            new[]{51,313,79,294,93,283,118,303,116,333,59,343});
        default:return new Walker(161,259,105,302,330,0x534345,0x554447,36,20,7,.56f,
            new[]{0,0,320,0,320,310,270,315,239,303,251,251,224,242,197,310,181,312,162,329,138,305,134,274,96,271,60,300,48,326,0,297},
            new[]{53,314,92,297,114,291,130,307,126,330,53,333});
        }
    }
    static void Walk(){
        Walker r=Rig();
        float swing=Sin(t),rise=-r.bob*Sin(t)*Sin(t);
        float offset=352-r.sole-(role==13?11:0);
        float sway=(role==11?4:2)*swing;
        if(role==15){
            float y=offset+rise;
            Poly(C(0x50121e),V(116,250+y),V(252,220+y),V(270,296+y),V(178,314+y));
            Poly(C(0x972322),V(203,230+y),V(248,298+y),V(226,305+y));
        }
        for(int j=0;j<2;j++){
            bool far=j==0;
            float p=(t+(far?.5f:0))%1;
            var step=Contact(p,r.stance,r.lift);
            var h=V(r.x+(far?13:-12)+sway,r.y+rise+offset);
            // The mantle and shields occlude the rear boot on the stock bulky poses.
            float track=role==5||role==15?27:role==2||role==4||role==10||role==13?20:10;
            var a=V(r.x+(far?track:-track)+step.X,r.bootY+offset+step.Y-(far?4:0)+(role==10?3:0));
            float width=r.width*(far?.87f:1);
            var k=Knee(h,a,(r.bootY-r.y)*.57f+5,.78f);
            var cloth=Hue(C(r.cloth),far?.64f:1);
            var leather=Hue(C(r.leather),far?.65f:1);
            Bone(h,k,width,cloth);Bone(k,a,width*.82f,leather);
            if(role==3||role==11||role==13){
                Oval(k,width*.58f,width*.46f,ink);
                Oval(k,width*.52f,width*.4f,cloth);
                Oval(Add(k,-width*.19f,-width*.12f),width*.19f,width*.11f,Hue(cloth,1.35f));
                for(int j2=0;j2<2;j2++){
                    P strap=Mid(k,a,.32f+j2*.29f);
                    float len=(float)Math.Sqrt((a.X-k.X)*(a.X-k.X)+(a.Y-k.Y)*(a.Y-k.Y));
                    float dx=(a.Y-k.Y)*width*.41f/Math.Max(1,len);
                    float dy=(k.X-a.X)*width*.41f/Math.Max(1,len);
                    Stroke(Add(strap,dx,dy),Add(strap,-dx,-dy),5,ink);
                    Stroke(Add(strap,dx,dy),Add(strap,-dx,-dy),3,Hue(leather,1.5f));
                }
            }
            if(role==14||role==15||role==5||role==12||role==2){
                Stroke(Add(k,-width*.4f,0),Add(k,width*.4f,-3),7,ink);
                Stroke(Add(k,-width*.4f,0),Add(k,width*.4f,-3),4,Hue(leather,1.72f));
            }
            float pitch=p<r.stance?0:Sin((p-r.stance)/(1-r.stance))*16;
            if(role==10)pitch-=22;
            Part(V(r.bootX,r.bootY),a,pitch,r.shoe);
        }

        if(role==13){
            // Hide the cut line below the shoulder pads throughout the arm swing.
            Bone(V(78,200+offset+rise),V(61,243+offset+rise),45,C(0x606922));
            Bone(V(226,196+offset+rise),V(229,235+offset+rise),48,C(0x616a28));
            Part(V(68,196),V(68+sway,196+offset+rise),-7*swing,
              0,168,65,172,99,194,91,257,96,293,70,324,0,325);
            Part(V(166,200),V(166+sway,200+offset+rise),swing,
              0,0,320,0,320,266,277,269,214,234,172,259,161,287,138,240,102,239,76,223,51,207,0,211);
            Part(V(239,193),V(239+sway,187+offset+rise-5*swing),7*swing,
              206,207,246,181,271,189,293,250,283,284,244,348,163,344,161,304,193,270);
        }else{
            Part(V(r.x,r.y),V(r.x+sway,r.y+offset+rise),swing*(role==5?1.5f:.95f),r.body);
        }
    }
    // Continuous tapered leg silhouette. Only the outside contour gets ink;
    // internal joints overlap and are covered by the next layer of fur.
    static P Edge(P p,P from,P to,float width){
        float dx=to.X-from.X,dy=to.Y-from.Y;
        float scale=width/Math.Max(1,(float)Math.Sqrt(dx*dx+dy*dy));
        return Add(p,dy*scale,-dx*scale);
    }
    static void FurLeg(P root,P joint,P hock,P foot,bool front,bool far,bool rider){
        var coat=C(rider?0x493b40:0x746977);
        var sock=C(rider?0x655154:front?0xe9ddce:0xbdb0aa);
        float shade=far?.53f:1;
        var a=Hue(coat,shade);var b=Hue(sock,shade);
        float w=front?21:29;
        P upper=Mid(root,joint,.46f);
        P lower=Mid(joint,hock,.45f);
        // Measure width normal to each segment, including the nearly horizontal hock
        // during collection. Horizontal offsets alone pinch this segment to a line.
        P[] contour={
            Add(root,-w*.75f,-12),Edge(upper,root,joint,-w),Edge(joint,upper,lower,-18),
            Edge(lower,joint,hock,-15),Edge(hock,lower,foot,-13),Add(foot,-14,-2),
            Add(foot,13,3),Edge(hock,lower,foot,13),Edge(lower,joint,hock,15),
            Edge(joint,upper,lower,18),Edge(upper,root,joint,w),Add(root,w*.7f,-12)};
        using(var path=new GraphicsPath()){
            path.AddClosedCurve(contour,.31f);
            using(var fill=new LinearGradientBrush(root,foot,a,b))g.FillPath(fill,path);
            using(var pen=new Pen(ink,2.6f))g.DrawPath(pen,path);
            var save=g.Save();g.SetClip(path,CombineMode.Intersect);
            for(int i=0;i<3;i++){
                var start=i==0?root:i==1?joint:hock;
                var end=i==0?joint:i==1?hock:foot;
                Color c=i==0?a:i==1?Hue(b,.84f):b;
                int count=i==0?23:14;
                for(int j=0;j<count;j++){
                    float u=(j*5%count)/(float)count;
                    float dx=((j*13%19)-9)*(i==0?w/10:1.45f);
                    var v=Add(Mid(start,end,u),dx,0);
                    float slope=(end.X-start.X)*.25f;
                    Poly(Hue(c,(dx<0?1.12f:.77f)+.12f*Sin(j*.71f)),Add(v,-4,-5),Add(v,5,-7),Add(v,slope+3,11+j%7));
                }
            }
            g.Restore(save);
        }
        var at=rider?V(273,303):V(268,266);
        Part(at,foot,Math.Max(-12,(foot.Y-334)*.26f),rider?
            new[]{251,298,263,289,281,290,298,299,300,326,244,325}:
            new[]{240,266,254,257,283,258,299,267,297,294,240,292});
        // Break up the ankle seam with a few tapered locks from the cuff.
        for(int k=-2;k<=2;k++){
            P basePt=Add(foot,4*k,-10);
            Poly(Hue(b,.88f+.13f*Sin(k*.37f)),Add(basePt,-3,-5),Add(basePt,3,-4),Add(basePt,-3,8-k%2*3));
        }
        if(far)Oval(foot,21,10,Color.FromArgb(60,23,17,25));
    }
    static void Wolf(){
        bool rider=role==7;
        float heave=Sin(2*t)*5-3,back=Sin(2*t+.16f)*5-3;
        float y=rider?0:15;
        var hip=V(215+Sin(t)*3,185+y+back);
        var shoulder=V(142,205+y+heave);
        var tail=rider?V(242,219):V(229,167);
        Part(tail,Add(tail,rider?0:-5,back+y),7*Sin(t+.07f),rider?
            new[]{241,181,320,185,320,260,292,265,266,255,247,229}:
            new[]{203,166,226,128,228,69,320,69,320,202,260,186,238,178});
        for(int i=0;i<4;i++){
            bool front=i%2==1,far=i<2;
            if(i==2){
                // Belly under the shoulder. No rounded cap hanging below the flank.
                var c=C(rider?0x2e252b:0x453c48);
                Poly(c,Add(shoulder,-26,-24),Add(hip,17,-20),Add(hip,16,28),
                    Add(hip,-12,35),Add(shoulder,22,37),Add(shoulder,-12,32));
            }
            float p=(t+(front?0:.49f)+(far?.19f:0))%1;
            var step=Contact(p,.36f,front?42:38);
            var root=front?shoulder:hip;
            var foot=V((front?100:236)+step.X+(far?(front?14:-12):-2),(rider?337:331)+step.Y-(far?6:0)-(front?0:2));
            var joint=Knee(root,foot,front?65:73,front?-.58f:.72f);
            var hock=Mid(joint,foot,.54f);
            hock.X+=front?-3:12;
            FurLeg(root,joint,hock,foot,front,far,rider);
        }
        var pivot=V(161,205);
        Part(pivot,Add(pivot,0,y+(heave+back)*.5f),(back-heave)*.37f,rider?
            new[]{0,0,320,0,320,183,247,187,254,217,244,247,231,242,220,279,200,262,180,249,158,257,142,265,147,246,129,266,136,248,104,287,77,307,59,314,23,298,0,279}:
            new[]{0,0,213,0,207,136,231,162,239,187,243,205,229,197,237,214,217,201,219,214,203,204,197,226,184,234,189,218,166,240,170,226,151,254,152,242,123,262,97,283,72,309,43,304,0,264});
    }

    static void Spider(){
        float rise=-6*Sin(2*t)*Sin(2*t);
        var pivot=V(161,184);
        for(int i=0;i<8;i++){
            int side=i%2==0?-1:1,row=i/2;
            var root=V(158+side*37,171+row*19+rise);
            float p=(t+(i%2)*.5f+(row%2)*.5f+row*.048f)%1;
            var step=Contact(p,.52f,31);
            float reach=119-18*row;
            var foot=V(160+side*reach+step.X*.66f,236+row*36+step.Y);
            var knee=V(159+side*(reach-34)+step.X*.28f,135+row*27+step.Y*.51f);
            var shin=V(159+side*(reach-1)+step.X*.53f,186+row*31+step.Y*.75f);
            var c=C(row<2?0x35482a:0x54741e);
            Bone(root,knee,18,c);Bone(knee,shin,16,c);
            Oval(knee,8,7,C(0x8cba37));Oval(Add(knee,-2,-3),3,2,C(0xf7ff82));
            Poly(ink,Add(shin,-11,0),Add(shin,11,0),Add(foot,0,6));
            Poly(c,Add(shin,-8,-1),Add(shin,8,-1),foot);
            Stroke(Add(shin,-5,1),Mid(shin,foot,.76f),2,C(0xa5d633));
        }
        Part(pivot,Add(pivot,0,rise),1.3f*Sin(t),new[]{116,38,271,38,304,102,298,164,280,194,228,213,205,197,182,229,159,255,131,307,111,269,90,266,96,221,119,166});
    }
    static void Main(string[] args){
        role=int.Parse(args[0]);stride=int.Parse(args[1]);
        art=new Bitmap(args[2]);
        int count=int.Parse(args[4]);
        using(var sheet=new Bitmap(640,192*(count/4))){
            using(var atlas=Graphics.FromImage(sheet)){
                atlas.InterpolationMode=InterpolationMode.HighQualityBicubic;
                for(int i=0;i<count;i++){
                    t=i/(float)count;
                    using(var frame=new Bitmap(320,384)){
                        using(g=Graphics.FromImage(frame)){
                            g.SmoothingMode=SmoothingMode.AntiAlias;
                            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                            if(role==6||role==7)Wolf();else if(role==8)Spider();else Walk();
                        }
                        // Guard the sampling margin of every atlas cell.
                        for(int edge=0;edge<384;edge++){
                            if(frame.GetPixel(0,edge).A>90||frame.GetPixel(319,edge).A>90)
                                throw new Exception("Gait reaches side edge: "+role+" at "+i);
                        }
                        atlas.DrawImage(frame,new Rectangle(i%4*160,i/4*192,160,192));
                    }
                }
            }
            sheet.Save(args[3],ImageFormat.Png);
        }
        art.Dispose();
    }
}
