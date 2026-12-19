// Toy-only bonus features. SDK data is never written to storage or analytics.
export const authorMid='1219488529';
export const LIVE_TOY='https://www.bilibili.com/toy/wanqi-studio/index.html';
export const BILIBILI_ORIGIN='https://www.bilibilitoy.com';
const day=86400;
export const validVideo=v=>v&&Number.isSafeInteger(v.aid)&&v.aid>0&&/^BV[A-Za-z0-9]{10}$/.test(v.bvid)&&Number.isSafeInteger(v.publishTime)&&v.publishTime>0;
function fail(type){throw Object.assign(new Error("互动查询未完成"),{codeName:type})}
export async function latestVideo(sdk,now=Math.floor(Date.now()/1000)){
  if(!sdk?.getAuthorVideoRange)fail("unsupported");
  // Ranges are chronological, limited to 50 and inclusive. Continue from the previous last timestamp.
  let end=now;
  for(const width of [7,30,180,365,365,365]){
    let start=end-width*day;
    let newest=null;
    const seen=new Set();
    for(let page=0;page<16;page++){
      if(start>=end){if(newest)return newest;fail("unavailable")}
      const info=await sdk.getAuthorVideoRange({start,end});
      if(!Array.isArray(info?.items)||typeof info.hasMore!=="boolean")fail("unavailable");
      let last=start;
      for(const video of info.items){
        if(!validVideo(video)||video.publishTime<start||video.publishTime>end)fail("unavailable");
        last=Math.max(last,video.publishTime);
        if(seen.has(video.bvid))continue;
        seen.add(video.bvid);
        if(!newest||video.publishTime>newest.publishTime||(video.publishTime===newest.publishTime&&video.aid>newest.aid))newest=video;
      }
      if(!info.hasMore){if(newest)return newest;break}
      if(last<=start)fail("unavailable");
      if(page===15)fail("unavailable");
      start=last;
    }
    end-=width*day;
  }
  fail("no_video");
}
export function validateFan({video,following,liked,coins,favorite}){
  return !!validVideo(video) && following===true && liked===true && Number.isSafeInteger(coins)&&coins>=1&&favorite===true;
}
export async function queryFan(sdk,showVideo=()=>{}){
  if(!sdk?.getAuthorRelation||!sdk?.getVideoUserActions)fail("unsupported");
  const video=await latestVideo(sdk);
  showVideo(video);
  const relation=await sdk.getAuthorRelation();
  if(relation?.status!=="ok" || typeof relation?.data?.isFollowing!=="boolean")fail(relation?.status||"unavailable");
  if(relation.data.isAuthor===true)return {video,author:true,unlocked:false};
  const action=await sdk.getVideoUserActions({videos:[{bvid:video.bvid}]});
  if(action?.status!=="ok"||!Array.isArray(action.items))fail(action?.status||"unavailable");
  const item=action.items.find(x=>x.bvid===video.bvid&&x.aid===video.aid);
  if(item?.status!=="ok"||typeof item.liked!=="boolean"||typeof item.favorited!=="boolean"||!Number.isSafeInteger(item.coinCount))fail(item?.status||"unavailable");
  const result={video,following:relation.data.isFollowing,liked:item.liked,coins:item.coinCount,favorite:item.favorited};
  return {...result,unlocked:validateFan(result)};
}
export const statusText=error=>({
  'unsupported':'当前环境不支持互动核验。请用已登录的哔哩哔哩客户端或电脑网页版打开本作品。',
  'unauthorized':'请先登录 B 站，再回来重新核验。',
  'not_logged_in':'请先登录 B 站，再回来重新核验。',
  'no_video':'暂未找到公开投稿，请稍后重试。',
  'denied':'未获得互动查询授权，仍可使用基础功能。',
  'toy_context_unavailable':'无法确认作品信息，请在 B 站正式页面重试。',
  'video_invisible':'视频暂不可见，请刷新查看最新投稿。',
  'video_not_found':'对应视频已变动，请重新核验。',
  'author_mismatch':'最新视频有变化，请重新查询。',
  'timeout':'查询超时，请检查网络后重试。'
}[error?.codeName||error?.type]||'暂时无法核验，保留本机棋谱。请稍后重试。');
