import { Suspense } from "react";
import { AddBookModal } from "@/components/add/add-book-modal";

export default function AddOverPage() {
  return (
    <Suspense>
      <AddBookModal closeBy="back" />
    </Suspense>
  );
}
