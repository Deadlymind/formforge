import { appManifest } from "@/kit/manifest";
import { site } from "@/site/info";

export const dynamic = "force-static";
export default () =>
  appManifest("formforge", {
    description: site.description,
    themeColor: "#dbeadc",
    backgroundColor: "#dbeadc",
    shortcuts: [
      { name: "Fill in a form", url: "/fill/" },
      { name: "Collect filled forms", url: "/collect/" },
    ],
  });
