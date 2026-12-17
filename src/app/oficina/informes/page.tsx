import { redirect } from "next/navigation";

/** Los informes ahora se ven en un solo panel para todos los perfiles de oficina. */
export default function InformesOficina() {
  redirect("/admin?f=todos");
}
