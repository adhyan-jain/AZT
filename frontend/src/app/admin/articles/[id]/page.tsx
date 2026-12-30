"use client";

import { useParams } from "next/navigation";
import StoryEditor from "@/components/admin/story-editor";

export default function EditArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <StoryEditor key={id} articleId={id} />;
}
