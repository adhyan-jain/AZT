import type { Metadata } from "next";
import ArticlesClient from "./ArticlesClient";

export const metadata: Metadata = {
  title: "समाचार — सभी लेख",
  description:
    "ऑल ज़ोन टाइम्स के सभी समाचार लेख। राजस्थान और भारत की ताज़ा खबरें पढ़ें।",
  openGraph: {
    title: "समाचार — ऑल ज़ोन टाइम्स",
    description: "सभी समाचार लेख — ऑल ज़ोन टाइम्स मासिक हिंदी समाचार पत्र",
  },
};

export default function ArticlesPage() {
  return <ArticlesClient />;
}
