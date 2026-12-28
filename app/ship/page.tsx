import { redirect } from "next/navigation";

// Ship week now lives inside Community.
export default function ShipPage() {
  redirect("/stream?view=week");
}
