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

  return {assets: [...bays, rotunda], draw, specialName};
})();
