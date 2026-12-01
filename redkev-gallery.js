// The five scrolling bays are cut through their shared columns. The rotunda fills one viewport.
const RedkevGallery = (() => {
  const bays = [
    'art/redkev-gallery/01-painting-salon.webp',
    'art/redkev-gallery/02-fossil-hall.webp',
    'art/redkev-gallery/03-sculpture-court.webp',
    'art/redkev-gallery/04-antiquities.webp',
    'art/redkev-gallery/05-mineral-cabinet.webp'
  ];
  const rotunda = 'art/redkev-gallery/06-crimson-rotunda.webp';
  const inkFlood = 'art/redkev-gallery/ink-flood.webp';
  const bayWidth = 1176;

  let phaseTwoShade;

  function draw(ctx, getImage, camera, phaseTwo) {
    if (phaseTwo) {
      const arena = getImage(rotunda);
      if (arena?.naturalWidth) {
        ctx.drawImage(arena, 0, 0);
        // Deepen the claret behind the cruiser while keeping the portrait and gilt legible.
        if (!phaseTwoShade) {
          phaseTwoShade = ctx.createLinearGradient(0, 0, 1280, 450);
          phaseTwoShade.addColorStop(0, 'rgba(31, 6, 25, 0.21)');
          phaseTwoShade.addColorStop(0.5, 'rgba(31, 6, 25, 0.28)');
          phaseTwoShade.addColorStop(1, 'rgba(22, 4, 23, 0.54)');
        }
        ctx.save();
        ctx.fillStyle = phaseTwoShade;
        ctx.fillRect(0, 0, 1280, 720);
        ctx.restore();
      }
      return;
    }
    const offset = Math.max(0, Math.round(camera));
    let bay = Math.floor(offset / bayWidth);
    for (let x = -(offset % bayWidth); x < ctx.canvas.width; x += bayWidth, bay++) {
      const image = getImage(bays[bay % bays.length]);
      if (image?.naturalWidth) ctx.drawImage(image, x, 0);
    }
  }

  function specialName(phaseIndex) {
    return phaseIndex===1?'Brushstroke Barrage':'Roller Press';
  }

  // Four screen-print impressions open into one another across the full strike area.
  function drawInkFlood(ctx, getImage, width, height, elapsed, duration) {
    const atlas = getImage(inkFlood);
    const progress = elapsed / Math.max(1, duration - 1);
    const frame = Math.min(3, Math.floor(progress * 4));
    const blend = Math.max(0, progress * 4 - frame - .40) / .60;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#19244866';
    ctx.fillRect(0, 0, width, height);
    if (atlas?.naturalWidth) {
      const sw = atlas.naturalWidth / 2, sh = atlas.naturalHeight / 2;
      function impression(index, opacity) {
        ctx.globalAlpha = opacity;
        const sx = index % 2 * sw, sy = Math.floor(index / 2) * sh;
        // A pressure wave pulls the wet print sideways. Sample inside each cell so
        // the displaced ink still spans the strike from wall to wall.
        const inset = 24;
        for (let y = 0; y < height; y += 12) {
          const band = Math.min(12, height - y);
          const shift = Math.round(inset * Math.sin(y / height * 6 - progress * 10));
          ctx.drawImage(atlas, sx + inset + shift, sy + y * sh / height,
            sw - inset * 2, band * sh / height, 0, y, width, band);
        }
      }
      impression(frame, .75 - .25 * progress);
      if (frame < 3 && blend > 0) impression(frame + 1, blend * .64);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#122238';
    ctx.fillRect(0, height - 3, width, 3);
    ctx.fillStyle = '#8ff6df';
    ctx.fillRect(0, height - 2, width, 2);
    ctx.restore();
  }

  return {assets: [...bays, rotunda], inkFlood, draw, drawInkFlood, specialName};
})();
