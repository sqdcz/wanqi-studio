// Compare the middle of each stone with the local diagonal surround. Avoid
// sampling grid axes, which also keeps dark star points from posing as stones.
export function stoneSamples({data,width},cols,rows,size){
  function sample(x,y,offsets){
    const brightness=[],chroma=[];
    for(const u of offsets)for(const v of offsets){
      const k=4*(Math.floor((y+.5+v)*size)*width+Math.floor((x+.5+u)*size));
      if(!data[k+3])continue;
      const r=data[k],g=data[k+1],b=data[k+2];
      brightness.push((3*r+6*g+b)/10);
      chroma.push(Math.max(r,g,b)-Math.min(r,g,b));
    }
    const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
    return [median(brightness),median(chroma)];
  }
  const center=[-.21,-.15,-.1,.1,.15,.21],ring=[-.48,-.43,.43,.48];
  const differences=[],adjusted=[];
  for(let i=0;i<cols*rows;i++){
    const x=i%cols,y=Math.floor(i/cols);
    const [light,saturation]=sample(x,y,center);
    const [back,color]=sample(x,y,ring);
    const contrast=light-back;
    differences.push(contrast);
    // A pale maple board and a porcelain stone can be equally bright. A
    // consistent neutral centre inside a coloured surround is extra evidence.
    const separation=color-saturation;
    const white=light>133&&contrast>=-8&&saturation<29&&color>25&&separation>20;
    const chalk=saturation<=18&&color<=26&&light>=215&&contrast>19;
    const score=white?Math.max(contrast,Math.min(108,contrast+separation*1.65)):chalk?Math.min(145,contrast*2.15):contrast;
    adjusted.push(score);
  }
  return {differences,adjusted};
}
