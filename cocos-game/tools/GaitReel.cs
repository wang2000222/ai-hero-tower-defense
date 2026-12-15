// Render a silent 8-second review of the sprite poses at game-like relative cadences.
// Compile with csc and pass its output to ffmpeg as BGRA, 960x960 at 24 fps.
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
class GaitReel {
 static void Main(){
  var names="杂兵 蜘蛛 盾兵 弓箭手 萨满 巨人 野狼 狼骑 毒蛛 祭司 爆破手 刺客 投石手 巨魔 禁卫 暴君".Split(' ');
  var root="assets/resources/enemies/";
  var pics=new Bitmap[16][];
  for(int i=0;i<16;i++){
   if(i<2){
    var path=i==0?"goblin-grunt/stride-":"swift-spider/walk-";
    pics[i]=new Bitmap[4-i];
    for(int j=0;j<pics[i].Length;j++)pics[i][j]=new Bitmap(root+(i==1&&j==1?"swift-spider/move":path+(i==1&&j==2?2:j+1))+".png");
   }else using(var sheet=new Bitmap(root+"forest/gait-"+i+".png")){
    pics[i]=new Bitmap[4*sheet.Height/192];
    for(int j=0;j<pics[i].Length;j++)pics[i][j]=sheet.Clone(new Rectangle(160*(j%4),192*(j/4),160,192),PixelFormat.Format32bppArgb);
   }
  }
  var cycles=new[]{13,18,10,14,11,7,17,16,17,10,12,15,9,7,8,5};
  using(var canvas=new Bitmap(960,960))using(var bg=new Bitmap(960,960))
  using(var text=new Font("Microsoft YaHei",17,FontStyle.Bold,GraphicsUnit.Pixel))
  using(var output=Console.OpenStandardOutput()){
    var buf=new byte[960*960*4];
    using(var draw=Graphics.FromImage(bg)){
      draw.Clear(Color.FromArgb(23,39,38));
      draw.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
      for(int i=0;i<16;i++){
        int x=120+i%4*240,y=192+i/4*240;
        using(var tile=new LinearGradientBrush(new Rectangle(x-116,y-188,232,232),Color.FromArgb(86,112,92),Color.FromArgb(49,72,61),90f)){
          draw.FillRectangle(tile,x-116,y-188,232,232);
        }
        using(var shadow=new SolidBrush(Color.FromArgb(90,10,22,16)))draw.FillEllipse(shadow,x-49,y-8,98,16);
        var size=draw.MeasureString(names[i],text);
        draw.DrawString(names[i],text,Brushes.Cornsilk,x-size.Width/2,y+13);
      }
    }
    for(int tick=0;tick<192;tick++){
      using(var draw=Graphics.FromImage(canvas)){
        draw.DrawImageUnscaled(bg,0,0);
        draw.InterpolationMode=InterpolationMode.HighQualityBicubic;
        for(int i=0;i<16;i++){
          var poses=pics[i];var index=tick*cycles[i]*poses.Length/192%poses.Length;
          draw.DrawImage(poses[index],new Rectangle(40+i%4*240,16+i/4*240,160,192));
        }
      }
      var data=canvas.LockBits(new Rectangle(0,0,960,960),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
      Marshal.Copy(data.Scan0,buf,0,buf.Length);canvas.UnlockBits(data);
      output.Write(buf,0,buf.Length);
    }
  }
 }
}
