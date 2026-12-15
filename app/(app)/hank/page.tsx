import { redirect } from "next/navigation";

// Hank's page grew into Pets; old links and home-screen shortcuts still land there.
export default function HankPage() {
  redirect("/pets");
}
