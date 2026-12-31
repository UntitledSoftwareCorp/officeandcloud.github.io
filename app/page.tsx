import { HeadquartersExperience } from "@/components/experience/HeadquartersExperience";

export default function HomePage() {
  // Keep the exported HTML and the first client render in sync across New Year.
  return <HeadquartersExperience copyrightYear={new Date().getUTCFullYear()} />;
}
