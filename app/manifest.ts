import type { MetadataRoute } from "next";

// Lets Examly be installed like an app on phones and computers
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Examly",
    short_name: "Examly",
    description: "Online exams for teachers and students",
    start_url: "/login",
    display: "standalone",
    background_color: "#f6f6f2",
    theme_color: "#3346e0",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
