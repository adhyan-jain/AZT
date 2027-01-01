import { publicMetadata } from "@/lib/metadata";
import { ContentPage, ContentState } from "@/components/azt/site-content";
import VideoPlayer from "@/components/azt/video-player";
import { loadSiteList } from "@/lib/site-api";
import type { Video } from "@/lib/site-content";

export const metadata = publicMetadata("/videos", "Videos");
export default async function VideosPage() {
  const videos = await loadSiteList<Video>("/videos");
  return <ContentPage title="Videos">
    {videos?.length ? <div className="grid gap-6 sm:grid-cols-2">{videos.map((video) => <VideoPlayer key={video.slug} video={video} feature />)}</div>
      : <ContentState failed={!videos} text="अभी कोई वीडियो प्रकाशित नहीं हुआ है।" />}
  </ContentPage>;
}
