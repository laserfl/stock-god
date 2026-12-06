function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function drawLogo(ctx, S, rad) {
  const cx = S / 2, cy = S / 2;
    const R = rad == null ? 240 : rad;
    const s = S / 1024;
    const line = '#4E130C', ink = '#3E0E08', cream = '#FFF9EC';
    const mint = '#2EC49D', coral = '#FFC24B';
    ctx.save();
    ctx.translate(cx - S / 2, cy - S / 2);
    ctx.scale(s, s);

    ctx.save();
    const bg = ctx.createLinearGradient(-512, -512, 512, 512);
    bg.addColorStop(0, '#FF8E6E'); bg.addColorStop(0.42, '#EC3E2C'); bg.addColorStop(1, '#A81C10');
    rr(ctx, -512, -512, 1024, 1024, R); ctx.fillStyle = bg; ctx.fill();
    ctx.clip();
    // 左上高光，和游戏内图标一致
    const gl = ctx.createRadialGradient(-250, -320, 10, -250, -320, 760);
    gl.addColorStop(0, 'rgba(255,255,255,.70)');
    gl.addColorStop(0.55, 'rgba(255,255,255,.14)');
    gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(-512, -512, 1024, 1024);
    // 底部三根小蜡烛，压得很淡
    ctx.globalAlpha = 0.20; ctx.fillStyle = '#FFFFFF';
    [[-430, 250], [-360, 190], [-292, 120]].forEach(([bx, by]) => { rr(ctx, bx, by, 46, 330 - by, 14); ctx.fill(); });
    ctx.globalAlpha = 0.24; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(210, 400); ctx.lineTo(300, 330); ctx.lineTo(360, 372); ctx.lineTo(432, 296); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // 牛整体略缩，留出图标安全边距，小尺寸更像 App 图标
    ctx.save();
    ctx.translate(0, 34);
    ctx.scale(0.84, 0.84);

    // 耳朵
    const ear = (side) => {
      ctx.save();
      ctx.translate(side * 296, 34); ctx.rotate(side * 0.22);
      ctx.beginPath(); ctx.ellipse(0, 0, 92, 70, 0, 0, Math.PI * 2);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = line; ctx.lineWidth = 30; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(side * 8, 4, 44, 30, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD3C4'; ctx.fill();
      ctx.restore();
    };
    ear(-1); ear(1);

    // 牛角 = K 线（奶白柱体 + 内嵌薄荷/珊瑚蜡烛，小尺寸也认得出是角）
    const horn = (side) => {
      ctx.save();
      ctx.translate(side * 236, -286); ctx.rotate(side * 0.78);
      const col = side < 0 ? mint : coral;
      ctx.fillStyle = cream; ctx.strokeStyle = line; ctx.lineWidth = 28;
      rr(ctx, -50, -190, 100, 224, 30); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col;
      rr(ctx, -24, -132, 48, 146, 16); ctx.fill();
      ctx.restore();
    };
    horn(-1); horn(1);

    // 头
    ctx.beginPath();
    ctx.moveTo(-300, -40);
    ctx.bezierCurveTo(-300, -190, -228, -268, -140, -276);
    ctx.bezierCurveTo(-52, -288, 52, -288, 140, -276);
    ctx.bezierCurveTo(228, -268, 300, -190, 300, -40);
    ctx.lineTo(300, 150);
    ctx.quadraticCurveTo(300, 318, 120, 330);
    ctx.quadraticCurveTo(0, 340, -120, 330);
    ctx.quadraticCurveTo(-300, 318, -300, 150);
    ctx.closePath();
    ctx.fillStyle = cream; ctx.fill();
    ctx.strokeStyle = line; ctx.lineWidth = 30; ctx.stroke();

    // 卷毛
    ctx.beginPath();
    ctx.moveTo(-52, -258); ctx.quadraticCurveTo(-8, -318, 48, -262);
    ctx.strokeStyle = line; ctx.lineWidth = 26; ctx.stroke();

    // 眼睛
    const eye = (side) => {
      ctx.beginPath(); ctx.ellipse(side * 132, 8, 32, 38, 0, 0, Math.PI * 2);
      ctx.fillStyle = ink; ctx.fill();
      ctx.beginPath(); ctx.ellipse(side * 132 - side * 9, -6, 10, 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
    };
    eye(-1); eye(1);

    // 口鼻
    ctx.beginPath(); ctx.ellipse(0, 188, 196, 128, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE6CC'; ctx.fill();
    ctx.strokeStyle = line; ctx.lineWidth = 24; ctx.stroke();
    const nose = (side) => {
      ctx.beginPath(); ctx.ellipse(side * 64, 172, 22, 30, side * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = ink; ctx.fill();
    };
    nose(-1); nose(1);
    ctx.beginPath(); ctx.moveTo(-52, 226); ctx.quadraticCurveTo(0, 262, 52, 226);
    ctx.strokeStyle = line; ctx.lineWidth = 18; ctx.stroke();

    // 腮红
    const blush = (side) => {
      ctx.beginPath(); ctx.ellipse(side * 240, 132, 46, 28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,150,140,.50)'; ctx.fill();
    };
    blush(-1); blush(1);
    ctx.restore();
    ctx.restore();
  }


