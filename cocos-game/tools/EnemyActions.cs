// Offline articulated attack (8 frames) and death (8 frames) atlas compiler.
// Reuses verified cutout polygons and IK rigs from EnemyGaits.cs without altering gait-*.png.
// Build from cocos-game with: node tools/build-enemy-actions.cjs
using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using P = System.Drawing.PointF;

class EnemyActions {
    static Graphics g;
    static Bitmap art;
    static int role;
    static string mode; // "attack" or "down"
    static float u;     // normalized 0..1 across 8 frames
    static int frameIdx;
    static readonly Color ink = Color.FromArgb(30, 18, 22);

    static float Sin(float phase) { return (float)Math.Sin(phase * Math.PI * 2); }
    static float Clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    static float Smooth(float a, float b, float x) {
        float t = Clamp01((x - a) / Math.Max(0.0001f, b - a));
        return t * t * (3 - 2 * t);
    }
    static Color C(int rgb) { return Color.FromArgb(255, (rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255); }
    static Color Hue(Color c, float amount) {
        return Color.FromArgb(c.A, Math.Min(255, (int)(c.R * amount)), Math.Min(255, (int)(c.G * amount)), Math.Min(255, (int)(c.B * amount)));
    }
    static P V(float x, float y) { return new P(x, y); }
    static P Add(P a, float x, float y) { return V(a.X + x, a.Y + y); }
    static P Mid(P a, P b, float k) { return V(a.X + (b.X - a.X) * k, a.Y + (b.Y - a.Y) * k); }
    static void Oval(P p, float rx, float ry, Color color) {
        using (var b = new SolidBrush(color)) g.FillEllipse(b, p.X - rx, p.Y - ry, 2 * rx, 2 * ry);
    }
    static void Stroke(P a, P b, float w, Color c) {
        using (var pen = new Pen(c, w)) { pen.StartCap = pen.EndCap = LineCap.Round; g.DrawLine(pen, a, b); }
    }
    static void Bone(P a, P b, float w, Color c) {
        Stroke(a, b, w + 4, ink); Stroke(a, b, w, Hue(c, .64f));
        Stroke(Add(a, -w * .1f, -1), Add(b, -w * .1f, -1), w * .72f, c);
        Stroke(Add(a, -w * .25f, -2), Add(Mid(a, b, .81f), -w * .25f, -2), w * .15f, Hue(c, 1.32f));
    }
    static void Poly(Color c, params P[] p) { using (var b = new SolidBrush(c)) g.FillPolygon(b, p); }
    static void Part(P pivot, P target, float angle, params int[] coords) {
        var save = g.Save();
        g.TranslateTransform(target.X, target.Y); g.RotateTransform(angle); g.TranslateTransform(-pivot.X, -pivot.Y);
        var p = new Point[coords.Length / 2];
        for (int i = 0; i < p.Length; i++) p[i] = new Point(coords[i * 2], coords[i * 2 + 1]);
        using (var path = new GraphicsPath()) {
            path.AddPolygon(p); g.SetClip(path, CombineMode.Intersect);
            g.DrawImage(art, new Rectangle(0, 0, 320, 384), 0, 0, 320, 384, GraphicsUnit.Pixel);
        }
        g.Restore(save);
    }
    static P Knee(P hip, P ankle, float length, float side) {
        float x = ankle.X - hip.X, y = ankle.Y - hip.Y, d = Math.Max(1, (float)Math.Sqrt(x * x + y * y));
        float bend = (float)Math.Sqrt(Math.Max(12, length * length - d * d * .25f));
        return Add(Mid(hip, ankle, .5f), -side * y / d * bend, side * x / d * bend);
    }
    static P Edge(P p, P from, P to, float width) {
        float dx = to.X - from.X, dy = to.Y - from.Y;
        float scale = width / Math.Max(1, (float)Math.Sqrt(dx * dx + dy * dy));
        return Add(p, dy * scale, -dx * scale);
    }

    class Walker {
        public int[] body, shoe;
        public int x, y, bootX, bootY, sole, cloth, leather;
        public float width;
        public Walker(int x, int y, int bx, int by, int bottom, int cloth, int leather, float width, int[] body, int[] shoe) {
            this.x = x; this.y = y; bootX = bx; bootY = by; sole = bottom; this.cloth = cloth; this.leather = leather;
            this.width = width; this.body = body; this.shoe = shoe;
        }
    }

    static Walker Rig() {
        switch (role) {
        case 2: return new Walker(155, 302, 107, 330, 352, 0x757235, 0x6b4037, 27,
            new[] { 0,0,320,0,320,300,244,315,230,343,161,350,147,323,115,315,106,297,60,324,0,320 },
            new[] { 57,325,118,321,124,356,59,357 });
        case 3: return new Walker(195, 250, 113, 315, 345, 0x98a52f, 0x85472e, 31,
            new[] { 0,0,320,0,320,267,271,255,245,241,231,263,212,259,194,278,184,274,175,291,161,257,145,252,110,267,94,253,114,281,122,299,111,319,104,316,108,302,60,273,0,257 },
            new[] { 69,314,104,319,126,319,127,340,93,351,69,347 });
        case 4: return new Walker(169, 302, 132, 333, 351, 0x766238, 0x633a29, 23,
            new[] { 0,0,320,0,320,310,244,326,215,310,186,322,169,331,159,346,143,323,140,301,109,297,107,347,76,354,0,350 },
            new[] { 94,331,117,324,140,325,143,356,92,357 });
        case 5: return new Walker(164, 284, 111, 321, 352, 0x8a8438, 0x6f4131, 38,
            new[] { 0,0,320,0,320,304,251,313,212,318,201,318,190,333,182,348,150,343,145,299,116,278,100,295,91,320,51,319,0,290 },
            new[] { 60,328,89,318,94,307,133,313,140,336,134,357,60,357 });
        case 9: return new Walker(180, 292, 141, 326, 344, 0x916a4a, 0x74452e, 22,
            new[] { 0,0,320,0,320,332,272,327,253,310,236,316,219,303,202,325,188,336,163,320,158,310,128,316,102,319,96,347,72,350,0,311 },
            new[] { 118,324,135,317,156,320,166,346,116,351 });
        case 10: return new Walker(173, 266, 92, 306, 343, 0x6c762c, 0x68371f, 33,
            new[] { 0,0,320,0,320,272,254,281,221,285,208,278,193,310,180,298,170,310,150,292,134,303,119,274,99,266,70,274,0,263 },
            new[] { 42,301,60,288,91,296,112,308,111,338,89,346,48,327 });
        case 11: return new Walker(172, 232, 79, 306, 336, 0x503449, 0x523036, 27,
            new[] { 0,0,320,0,320,273,251,266,233,290,186,327,180,321,212,273,187,270,168,286,154,253,125,255,117,233,88,226,61,231,0,330 },
            new[] { 40,312,69,300,91,303,104,326,53,341,38,333 });
        case 12: return new Walker(161, 260, 116, 315, 345, 0x939735, 0x805034, 35,
            new[] { 0,0,320,0,320,314,241,306,234,277,201,275,181,316,143,292,135,302,117,256,77,253,68,332,0,332 },
            new[] { 72,318,95,310,99,300,137,299,147,336,127,349,77,348 });
        case 13: return new Walker(164, 246, 128, 297, 321, 0x69762a, 0x656024, 43,
            new[] { 0,0,320,0,320,269,279,286,253,339,164,344,164,303,196,259,173,277,159,299,142,242,111,238,98,253,95,301,80,326,0,332 },
            new[] { 82,304,116,291,144,292,163,310,154,325,82,326 });
        case 14: return new Walker(158, 236, 93, 304, 338, 0x916323, 0xc58214, 35,
            new[] { 0,0,320,0,320,327,268,322,207,261,190,275,156,292,147,266,118,242,103,241,62,274,50,311,0,310 },
            new[] { 51,313,79,294,93,283,118,303,116,333,59,343 });
        default: return new Walker(161, 259, 105, 302, 330, 0x534345, 0x554447, 36,
            new[] { 0,0,320,0,320,310,270,315,239,303,251,251,224,242,197,310,181,312,162,329,138,305,134,274,96,271,60,300,48,326,0,297 },
            new[] { 53,314,92,297,114,291,130,307,126,330,53,333 });
        }
    }

    static void FurLeg(P root, P joint, P hock, P foot, bool front, bool far, bool rider, float pawAngle) {
        var coat = C(rider ? 0x493b40 : 0x746977);
        var sock = C(rider ? 0x655154 : front ? 0xe9ddce : 0xbdb0aa);
        float shade = far ? .53f : 1;
        var a = Hue(coat, shade); var b = Hue(sock, shade);
        float w = front ? 21 : 29;
        P upper = Mid(root, joint, .46f);
        P lower = Mid(joint, hock, .45f);
        P[] contour = {
            Add(root, -w * .75f, -12), Edge(upper, root, joint, -w), Edge(joint, upper, lower, -18),
            Edge(lower, joint, hock, -15), Edge(hock, lower, foot, -13), Add(foot, -14, -2),
            Add(foot, 13, 3), Edge(hock, lower, foot, 13), Edge(lower, joint, hock, 15),
            Edge(joint, upper, lower, 18), Edge(upper, root, joint, w), Add(root, w * .7f, -12) };
        using (var path = new GraphicsPath()) {
            path.AddClosedCurve(contour, .31f);
            using (var fill = new LinearGradientBrush(root, foot, a, b)) g.FillPath(fill, path);
            using (var pen = new Pen(ink, 2.6f)) g.DrawPath(pen, path);
            var save = g.Save(); g.SetClip(path, CombineMode.Intersect);
            for (int i = 0; i < 3; i++) {
                var start = i == 0 ? root : i == 1 ? joint : hock;
                var end = i == 0 ? joint : i == 1 ? hock : foot;
                Color c = i == 0 ? a : i == 1 ? Hue(b, .84f) : b;
                int count = i == 0 ? 18 : 11;
                for (int j = 0; j < count; j++) {
                    float f = (j * 5 % count) / (float)count;
                    float dx = ((j * 13 % 19) - 9) * (i == 0 ? w / 10 : 1.45f);
                    var v = Add(Mid(start, end, f), dx, 0);
                    float slope = (end.X - start.X) * .25f;
                    Poly(Hue(c, (dx < 0 ? 1.12f : .77f) + .12f * Sin(j * .71f)), Add(v, -4, -5), Add(v, 5, -7), Add(v, slope + 3, 11 + j % 7));
                }
            }
            g.Restore(save);
        }
        var at = rider ? V(273, 303) : V(268, 266);
        Part(at, foot, pawAngle, rider ?
            new[] { 251,298,263,289,281,290,298,299,300,326,244,325 } :
            new[] { 240,266,254,257,283,258,299,267,297,294,240,292 });
        for (int k = -2; k <= 2; k++) {
            P basePt = Add(foot, 4 * k, -10);
            Poly(Hue(b, .88f + .13f * Sin(k * .37f)), Add(basePt, -3, -5), Add(basePt, 3, -4), Add(basePt, -3, 8 - k % 2 * 3));
        }
        if (far) Oval(foot, 21, 10, Color.FromArgb(60, 23, 17, 25));
    }

    static void DrawSlashArc(float cx, float cy, float rx, float ry, float startDeg, float sweepDeg, Color col, float w) {
        using (var pen = new Pen(col, w)) {
            pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
            g.DrawArc(pen, cx - rx, cy - ry, rx * 2, ry * 2, startDeg, sweepDeg);
        }
    }

    static void WolfAction() {
        bool rider = role == 7;
        float baseY = rider ? 0 : 15;
        int[] tailPoly = rider
            ? new[] { 241,181,320,185,320,260,292,265,266,255,247,229 }
            : new[] { 203,166,226,128,228,69,320,69,320,202,260,186,238,178 };
        int[] bodyPoly = rider
            ? new[] { 0,0,320,0,320,183,247,187,254,217,244,247,231,242,220,279,200,262,180,249,158,257,142,265,147,246,129,266,136,248,104,287,77,307,59,314,23,298,0,279 }
            : new[] { 0,0,213,0,207,136,231,162,239,187,243,205,229,197,237,214,217,201,219,214,203,204,197,226,184,234,189,218,166,240,170,226,151,254,152,242,123,262,97,283,72,309,43,304,0,264 };

        if (mode == "attack") {
            // 8-frame anatomically coordinated pounce:
            // 0-1: deep coiled crouch (haunches drop, hind hocks compress, shoulders lower)
            // 2-3: explosive forward/upward spring (hind legs drive back, front paws reach out)
            // 4-5: bite/claw slam landing (front paws plant hard with slash arc, hind legs tuck)
            // 6-7: clean grounded recovery back to stance
            float coil = Smooth(0.0f, 0.22f, u) * (1 - Smooth(0.24f, 0.42f, u));
            float leap = Smooth(0.20f, 0.44f, u) * (1 - Smooth(0.50f, 0.72f, u));
            float slam = Smooth(0.45f, 0.60f, u) * (1 - Smooth(0.66f, 0.92f, u));

            float shX = 142 + coil * 14 - leap * 18 - slam * 10;
            float shY = 205 + baseY + coil * 22 - leap * 26 + slam * 12;
            float hpX = 215 + coil * 10 - leap * 12 - slam * 6;
            float hpY = 185 + baseY + coil * 26 - leap * 14 + slam * 6;
            float pitch = coil * -6f + leap * 13f + slam * -5f;

            var shoulder = V(shX, shY);
            var hip = V(hpX, hpY);
            var tailBase = rider ? V(242, 219) : V(229, 167);
            Part(tailBase, Add(hip, rider ? 24 : 12, rider ? 28 : -16), pitch * 0.7f - coil * 14f + leap * 12f, tailPoly);

            for (int i = 0; i < 4; i++) {
                bool front = i % 2 == 1, far = i < 2;
                if (i == 2) {
                    var c = C(rider ? 0x2e252b : 0x453c48);
                    Poly(c, Add(shoulder, -24, -22), Add(hip, 16, -18), Add(hip, 14, 28),
                        Add(hip, -12, 34), Add(shoulder, 20, 35), Add(shoulder, -10, 30));
                }
                var root = front ? shoulder : hip;
                float gndY = (rider ? 336 : 330) - (far ? 6 : 0);
                float fx, fy, pawAng;
                if (front) {
                    // Front legs brace during crouch, reach forward & up during pounce, slam down on bite
                    fx = 104 + (far ? 18 : -4) + coil * 10 - leap * (far ? 12 : 24) - slam * (far ? 6 : 16);
                    fy = gndY - leap * (far ? 32 : 46) - coil * 2;
                    pawAng = leap * -26f + slam * 6f;
                } else {
                    // Hind legs stay firmly grounded for coil push-off, extend back at leap apex, tuck cleanly on landing
                    fx = 232 + (far ? -14 : 6) + coil * 4 + leap * (far ? 10 : 18) - slam * 10;
                    fy = gndY - leap * (far ? 12 : 18);
                    pawAng = leap * 18f;
                }
                // Keep strictly within cell X margins [42..282]
                fx = Math.Max(48, Math.Min(276, fx));
                var foot = V(fx, fy);
                var joint = Knee(root, foot, front ? 65 : 73, front ? -.58f : .72f);
                var hock = Mid(joint, foot, .54f);
                hock.X += front ? -3 : 12;
                FurLeg(root, joint, hock, foot, front, far, rider, pawAng);
            }
            var pivot = V(161, 205);
            Part(pivot, V(161 + (shX - 142) * 0.85f, 205 + baseY + (shY - (205 + baseY)) * 0.8f), pitch, bodyPoly);

            // Crisp pounce bite / spear-thrust energy arc at strike frames (3..5)
            if (frameIdx >= 3 && frameIdx <= 5) {
                float alpha = frameIdx == 4 ? 225 : 145;
                Color arcCol = rider ? Color.FromArgb((int)alpha, 255, 224, 150) : Color.FromArgb((int)alpha, 248, 252, 255);
                DrawSlashArc(88, 255, 42, 56, 130, 110, arcCol, frameIdx == 4 ? 5.5f : 3.5f);
            }
        } else {
            // 8-frame anatomically joined wolf collapse:
            // 0-1: stagger rear-back; 2-4: hips & shoulders buckle downward while legs fold via IK; 5-7: side rest on ground
            float stagger = Smooth(0.0f, 0.22f, u) * (1 - Smooth(0.24f, 0.45f, u));
            float fall = Smooth(0.18f, 0.78f, u);
            float settle = Smooth(0.75f, 1.0f, u);

            float shX = 142 + stagger * 14 + fall * 16;
            float shY = 205 + baseY - stagger * 14 + fall * 76 + settle * 4;
            float hpX = 215 + stagger * 8 + fall * 6;
            float hpY = 185 + baseY + stagger * 4 + fall * 86 + settle * 4;
            float pitch = stagger * -10f + fall * 24f;

            var shoulder = V(shX, shY);
            var hip = V(hpX, hpY);
            var tailBase = rider ? V(242, 219) : V(229, 167);
            Part(tailBase, Add(hip, rider ? 20 : 12, rider ? 22 : -10), pitch * 0.8f + fall * 28f, tailPoly);

            for (int i = 0; i < 4; i++) {
                bool front = i % 2 == 1, far = i < 2;
                if (i == 2) {
                    var c = C(rider ? 0x2e252b : 0x453c48);
                    Poly(c, Add(shoulder, -20, -18), Add(hip, 14, -16), Add(hip, 12, 24),
                        Add(hip, -10, 28), Add(shoulder, 18, 30), Add(shoulder, -8, 26));
                }
                var root = front ? shoulder : hip;
                float gndY = (rider ? 340 : 336) - (far ? 5 : 0);
                float fx = front
                    ? 104 + (far ? 22 : 0) + stagger * 10 - fall * (far ? 8 : 22)
                    : 226 + (far ? -16 : 4) - fall * (far ? 12 : 24);
                float fy = gndY - stagger * (front ? 18 : 2);
                fx = Math.Max(50, Math.Min(272, fx));
                var foot = V(fx, fy);
                var joint = Knee(root, foot, front ? 62 : 70, front ? -.62f : .74f);
                var hock = Mid(joint, foot, .52f);
                hock.X += front ? -4 : 10;
                FurLeg(root, joint, hock, foot, front, far, rider, fall * (front ? -28f : 24f));
            }
            var pivot = V(161, 205);
            Part(pivot, V(161 + (shX - 142) * 0.85f, 205 + baseY + (shY - (205 + baseY)) * 0.85f), pitch, bodyPoly);
        }
    }

    static void SpiderAction() {
        var pivot = V(161, 184);
        if (mode == "attack") {
            float rear = Smooth(0.0f, 0.28f, u) * (1 - Smooth(0.32f, 0.52f, u));
            float strike = Smooth(0.34f, 0.56f, u) * (1 - Smooth(0.62f, 0.92f, u));
            float bodyY = -rear * 24 + strike * 10;
            float bodyX = rear * 10 - strike * 16;
            float ang = rear * 15f - strike * 11f;
            for (int i = 0; i < 8; i++) {
                int side = i % 2 == 0 ? -1 : 1, row = i / 2;
                var root = V(158 + bodyX + side * 37, 171 + row * 19 + bodyY);
                float reach = 116 - 18 * row;
                bool frontPair = row <= 1;
                float lift = frontPair ? (rear * 58 - strike * 12) : 0;
                float lungeX = frontPair ? (-strike * 22 + rear * 10) : 0;
                var foot = V(Math.Max(28, Math.Min(292, 160 + side * reach + lungeX)), 236 + row * 36 - lift);
                var knee = V(Math.Max(26, Math.Min(294, 159 + side * (reach - 34) + lungeX * 0.5f)), 135 + row * 27 - lift * 0.7f + bodyY * 0.4f);
                var shin = V(Math.Max(26, Math.Min(294, 159 + side * (reach - 2) + lungeX * 0.8f)), 186 + row * 31 - lift * 0.85f + bodyY * 0.2f);
                var c = C(row < 2 ? 0x35482a : 0x54741e);
                Bone(root, knee, 18, c); Bone(knee, shin, 16, c);
                Oval(knee, 8, 7, C(0x8cba37));
                Poly(ink, Add(shin, -11, 0), Add(shin, 11, 0), Add(foot, 0, 6));
                Poly(c, Add(shin, -8, -1), Add(shin, 8, -1), foot);
            }
            Part(pivot, Add(pivot, bodyX, bodyY), ang,
                new[] { 116,38,271,38,304,102,298,164,280,194,228,213,205,197,182,229,159,255,131,307,111,269,90,266,96,221,119,166 });
            if (frameIdx == 3 || frameIdx == 4) {
                DrawSlashArc(82, 238, 32, 42, 120, 120, Color.FromArgb(200, 195, 255, 110), 4.5f);
            }
        } else {
            // Spider legs curl inward tightly while abdomen slumps to ground
            float curl = Smooth(0.10f, 0.82f, u);
            float drop = curl * 48f;
            for (int i = 0; i < 8; i++) {
                int side = i % 2 == 0 ? -1 : 1, row = i / 2;
                var root = V(158 + side * 34, 171 + row * 18 + drop);
                float reach = (116 - 18 * row) * (1 - curl * 0.56f);
                var foot = V(160 + side * reach, 236 + row * 34 + curl * (22 - row * 10));
                var knee = V(159 + side * (reach * 0.85f), 135 + row * 25 + drop + curl * 38);
                var shin = V(159 + side * (reach * 1.05f), 186 + row * 29 + drop + curl * 18);
                var c = C(row < 2 ? 0x35482a : 0x54741e);
                Bone(root, knee, 17, c); Bone(knee, shin, 15, c);
                Poly(ink, Add(shin, -10, 0), Add(shin, 10, 0), Add(foot, 0, 5));
                Poly(c, Add(shin, -7, -1), Add(shin, 7, -1), foot);
            }
            Part(pivot, Add(pivot, 0, drop), curl * 18f,
                new[] { 116,38,271,38,304,102,298,164,280,194,228,213,205,197,182,229,159,255,131,307,111,269,90,266,96,221,119,166 });
        }
    }

    static void BipedAction() {
        Walker r = Rig();
        float offset = 352 - r.sole - (role == 13 ? 11 : 0);
        bool heavy = role == 5 || role == 13 || role == 15 || role == 14;
        bool caster = role == 4 || role == 9;
        bool agile = role == 3 || role == 10 || role == 11;

        if (mode == "attack") {
            // Distinct archetype attack rhythm: windup (0-2) -> explosive release/slam (3-4) -> follow-through & recovery (5-7)
            float wind = Smooth(0.0f, 0.30f, u) * (1 - Smooth(0.32f, 0.50f, u));
            float strike = Smooth(0.32f, 0.54f, u) * (1 - Smooth(0.62f, 0.94f, u));

            float hipX = r.x + wind * (heavy ? 12 : 9) - strike * (agile ? 22 : heavy ? 14 : 16);
            float hipY = r.y + offset + wind * (heavy ? -6 : 6) + strike * (heavy ? 16 : 9);
            float torsoAng = wind * (heavy ? 13f : caster ? 10f : 11f) - strike * (heavy ? 16f : caster ? 8f : 13f);

            if (role == 15) {
                float cy = hipY - r.y;
                Poly(C(0x50121e), V(116, 250 + cy), V(252, 220 + cy), V(270, 296 + cy), V(178, 314 + cy));
                Poly(C(0x972322), V(203, 230 + cy), V(248, 298 + cy), V(226, 305 + cy));
            }

            float track = role == 5 || role == 15 ? 27 : role == 2 || role == 4 || role == 10 || role == 13 ? 20 : 12;
            for (int j = 0; j < 2; j++) {
                bool far = j == 0;
                var h = V(hipX + (far ? 13 : -12), hipY);
                // Front foot steps forward aggressively during strike while rear foot anchors & pushes off!
                float footDx = far ? (wind * 8 + strike * 14) : (wind * 6 - strike * (agile ? 28 : 20));
                float footLift = far ? 0 : (Smooth(0.24f, 0.42f, u) * (1 - Smooth(0.42f, 0.54f, u)) * 18);
                var a = V(Math.Max(52, Math.Min(268, r.x + (far ? track : -track) + footDx)), r.bootY + offset - (far ? 4 : 0) - footLift);
                float width = r.width * (far ? .87f : 1);
                var k = Knee(h, a, (r.bootY - r.y) * .57f + 5, .78f);
                var cloth = Hue(C(r.cloth), far ? .64f : 1);
                var leather = Hue(C(r.leather), far ? .65f : 1);
                Bone(h, k, width, cloth); Bone(k, a, width * .82f, leather);
                float pitch = (role == 10 ? -22 : 0) + (far ? strike * 12 : -footLift * 0.7f);
                Part(V(r.bootX, r.bootY), a, pitch, r.shoe);
            }

            if (role == 13) {
                // Troll 3-part articulated overhead smash: both massive arms raise high then slam down!
                float dy = hipY - r.y;
                float dx = hipX - r.x;
                float armAng = wind * 34f - strike * 42f;
                Bone(V(78 + dx, 200 + dy), V(61 + dx, 243 + dy), 45, C(0x606922));
                Bone(V(226 + dx, 196 + dy), V(229 + dx, 235 + dy), 48, C(0x616a28));
                Part(V(68, 196), V(68 + dx, 196 + dy - wind * 14 + strike * 10), armAng,
                    0,168,65,172,99,194,91,257,96,293,70,324,0,325);
                Part(V(166, 200), V(166 + dx, 200 + dy), torsoAng * 0.85f,
                    0,0,320,0,320,266,277,269,214,234,172,259,161,287,138,240,102,239,76,223,51,207,0,211);
                Part(V(239, 193), V(239 + dx, 187 + dy - wind * 18 + strike * 14), armAng * 1.1f,
                    206,207,246,181,271,189,293,250,283,284,244,348,163,344,161,304,193,270);
            } else {
                Part(V(r.x, r.y), V(hipX, hipY), torsoAng, r.body);
            }

            // Archetype-authentic impact / spell release accent on frames 3-4
            if (frameIdx == 3 || frameIdx == 4) {
                if (caster) {
                    Color glow = role == 9 ? Color.FromArgb(195, 130, 255, 165) : Color.FromArgb(195, 255, 185, 80);
                    Oval(V(88, 178), frameIdx == 4 ? 26 : 16, frameIdx == 4 ? 26 : 16, Color.FromArgb(110, glow.R, glow.G, glow.B));
                    Oval(V(88, 178), 10, 10, Color.FromArgb(230, 255, 255, 235));
                } else if (role == 2) {
                    // Shield bash impact shock curve
                    DrawSlashArc(84, 240, 28, 52, 125, 110, Color.FromArgb(215, 255, 238, 175), 5.5f);
                } else if (heavy) {
                    DrawSlashArc(94, 248, 56, 74, 120, 125, Color.FromArgb(225, 255, 212, 120), 7.5f);
                } else {
                    DrawSlashArc(88, 224, 38, 48, 125, 115, Color.FromArgb(210, 245, 250, 255), 4.5f);
                }
            }
        } else {
            // 8-frame articulated biped death: stagger -> knees buckle -> heavy backward topple onto ground
            float stagger = Smooth(0.0f, 0.22f, u) * (1 - Smooth(0.24f, 0.44f, u));
            float drop = Smooth(0.16f, 0.80f, u);
            float topple = Smooth(0.24f, 0.88f, u);

            float hipX = r.x + stagger * 10 + topple * 22;
            float hipY = r.y + offset + drop * Math.Min(78, 344 - (r.y + offset));
            float torsoAng = stagger * 8f + topple * (heavy ? 52f : 58f);

            float track = role == 5 || role == 15 ? 24 : 18;
            for (int j = 0; j < 2; j++) {
                bool far = j == 0;
                var h = V(hipX + (far ? 10 : -10), hipY);
                float fx = Math.Max(46, Math.Min(270, r.x + (far ? track : -track) - topple * (far ? 14 : 26)));
                float fy = r.bootY + offset - (far ? 4 : 0) - topple * (far ? 4 : 10);
                var a = V(fx, fy);
                float width = r.width * (far ? .87f : 1);
                var k = Knee(h, a, (r.bootY - r.y) * .57f + 5, .78f);
                var cloth = Hue(C(r.cloth), far ? .64f : 1);
                var leather = Hue(C(r.leather), far ? .65f : 1);
                Bone(h, k, width, cloth); Bone(k, a, width * .82f, leather);
                Part(V(r.bootX, r.bootY), a, topple * (far ? 32f : 42f), r.shoe);
            }

            // Constrain topple translation so rotated head never touches x=0 or x=319 edge!
            var safeHip = V(Math.Max(90, Math.Min(205, hipX)), Math.Min(336, hipY));
            Part(V(r.x, r.y), safeHip, Math.Min(48f, torsoAng), r.body);
        }
    }

    static void Main(string[] args) {
        role = int.Parse(args[0]);
        mode = args[1]; // "attack" or "down"
        art = new Bitmap(args[2]);
        string outPath = args[3];
        int count = 8; // 4 x 2 atlas = 640 x 384

        using (var sheet = new Bitmap(640, 384)) {
            using (var atlas = Graphics.FromImage(sheet)) {
                atlas.InterpolationMode = InterpolationMode.HighQualityBicubic;
                for (int i = 0; i < count; i++) {
                    frameIdx = i;
                    u = i / (float)(count - 1);
                    using (var frame = new Bitmap(320, 384)) {
                        using (g = Graphics.FromImage(frame)) {
                            g.SmoothingMode = SmoothingMode.AntiAlias;
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            if (role == 6 || role == 7) WolfAction();
                            else if (role == 8) SpiderAction();
                            else BipedAction();
                        }
                        // Safety clamp: ensure no stray pixels bleed onto x=0 or x=319 sampling borders
                        for (int y = 0; y < 384; y++) {
                            if (frame.GetPixel(0, y).A > 0) frame.SetPixel(0, y, Color.Transparent);
                            if (frame.GetPixel(319, y).A > 0) frame.SetPixel(319, y, Color.Transparent);
                        }
                        atlas.DrawImage(frame, new Rectangle(i % 4 * 160, i / 4 * 192, 160, 192));
                    }
                }
            }
            sheet.Save(outPath, ImageFormat.Png);
        }
        art.Dispose();
    }
}
