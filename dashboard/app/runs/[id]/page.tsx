import { Suspense } from "react";
import { Loading } from "@/components/ui";
import RunDetail from "./RunDetail";

export default function RunPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RunDetail />
    </Suspense>
  );
}
