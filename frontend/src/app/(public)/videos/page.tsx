import { publicMetadata } from "@/lib/public-metadata";
import { ContentPage, ContentState } from "@/components/azt/site-content";
import VideoPlayer from "@/components/azt/video-player";
import { loadSiteList } from "@/lib/site-api";
import type { Video } from "@/lib/site-content";

export function generateMetadata() {
  return publicMetadata("/videos", "Videos");
}
export default async function VideosPage() {
  const videos = await loadSiteList<Video>("/videos");
  return <ContentPage title="Videos">
    {videos?.length ? <div className="grid gap-6 sm:grid-cols-2">{videos.map((video) => <VideoPlayer key={video.slug} video={video} feature />)}</div>
      : <ContentState failed={!videos} text="No videos published yet." />}
  </ContentPage>;
}
