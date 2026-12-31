import { ContentPage, ContentState } from "@/components/azt/site-content";
import VideoPlayer from "@/components/azt/video-player";
import { loadSiteList } from "@/lib/site-api";
import type { Video } from "@/lib/site-content";

export const metadata = { title: "वीडियो" };
export default async function VideosPage() {
  const videos = await loadSiteList<Video>("/videos");
  return <ContentPage title="वीडियो">
    {videos?.length ? <div className="grid gap-6 sm:grid-cols-2">{videos.map((video) => <VideoPlayer key={video.slug} video={video} />)}</div>
      : <ContentState failed={!videos} text="अभी कोई वीडियो प्रकाशित नहीं हुआ है।" />}
  </ContentPage>;
}
