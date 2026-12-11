import * as THREE from 'three';

const prints = [
  ['Richiesta', '#f2f1e9', '#171914'], ['In arrivo', '#15f0ed', '#171914'],
  ['Agenda', '#dcdedc', '#1b1b19'], ['In coda', '#24272a', '#f6f5ee'],
  ['Risposta', '#f8f6f0', '#1e201e'], ['Conferma', '#dedbd3', '#272927'],
  ['Ricevuto', '#242623', '#f1efdf'], ['In uscita', '#e9e9e1', '#1d1f1a'],
];

// The sheets are printed objects. Their text, registration marks and linocut-like
// signs live on the surface and follow the perspective of the paper through space.
export function printStocks(renderer: THREE.WebGLRenderer) {
  return prints.map(([title, paper, ink], index) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 600;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Canvas 2D unavailable');
    const w = canvas.width, h = canvas.height;
    g.fillStyle = paper;
    g.fillRect(0,0,w,h);
    g.fillStyle = ink;
    g.strokeStyle = ink;
    const motif = index % 4;
    g.save();
    g.beginPath(); g.rect(25, 28, 965, 354); g.clip();
    if (index === 0) {
      // A question printed at billboard scale runs beyond the upper trim.
      g.font='bold 505px Georgia, serif';
      g.fillText('?', 170, 335);
      g.fillRect(710, 64, 226, 8);
      g.fillRect(710, 87, 136, 8);
    } else if (index === 1 || index === 7) {
      g.save();g.translate(index===7?996:0,0);g.scale(index===7?-1:1,1);
      g.fillRect(80,171,550,74);
      g.beginPath();g.moveTo(560,46);g.lineTo(874,208);g.lineTo(560,370);g.closePath();g.fill();g.restore();
    } else if (index === 2) {
      for (let row=0; row<3; row++) for(let col=0;col<7;col++) {
        g.fillStyle=(row===1 && col===4)?'#0891b2':ink;
        g.fillRect(56+col*137,53+row*99,96,59);
      }
      g.fillStyle=ink;
    } else if (index === 5) {
      g.lineWidth=76;g.lineCap='square';g.beginPath();g.moveTo(252,193);g.lineTo(412,313);g.lineTo(737,34);g.stroke();
    } else if (motif === 0) {
      for(let i=0;i<5;i++) {
        const x=i*210;g.beginPath();g.moveTo(x-180,380);g.lineTo(x+65,34);g.lineTo(x+151,34);g.lineTo(x-94,380);g.closePath();g.fill();
      }
    } else {
      for(let i=0;i<5;i++) {g.lineWidth=15;g.beginPath();g.arc(508,446,(index===6?105:140)+i*57,Math.PI, Math.PI*2);g.stroke();}
    }
    g.restore();
    g.fillRect(26,401,962,3);
    g.font = 'bold 128px Arial, Helvetica, sans-serif';
    g.textBaseline = 'alphabetic';
    g.fillText(title, 24, 551, 791);
    g.font = '28px monospace';
    const stamp = `0${index+1}`;
    g.fillText(stamp, 942-g.measureText(stamp).width, 546);
    g.fillRect(951, 511, 24, 35);
    // These swatches are sampled only on the sawn edge and the reverse face.
    g.fillStyle = index === 1 ? '#0891b2' : '#858277';g.fillRect(1000,0,9,600);
    g.fillStyle = paper;g.fillRect(1010,0,14,600);
    // Subtle deterministic ink variation breaks up large flat fields in close-up.
    const pixels=g.getImageData(0,0,w,h);
    let seed=3187+index;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const grain=(seed>>>28)*.34-2.55;
      pixels.data[i]+=grain;pixels.data[i+1]+=grain;pixels.data[i+2]+=grain;
    }
    g.putImageData(pixels,0,0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return new THREE.MeshStandardMaterial({ map:texture, roughness:.85, metalness:.02 });
  });
}
