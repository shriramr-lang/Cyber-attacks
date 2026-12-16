import { permanentRedirect } from "next/navigation";

/** The source list now lives on the methodology page; old links land on that section. */
export default function SourcesPage() {
  permanentRedirect("/methodology#sources");
}
