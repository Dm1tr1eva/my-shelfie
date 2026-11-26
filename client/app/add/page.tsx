import type { Metadata } from "next";
import { Suspense } from "react";
import { AddBookModal } from "@/components/add/add-book-modal";
import { Library } from "@/components/library";

export const metadata: Metadata = {
  title: "Add a book",
};

export default function AddPage() {
  return (
    <>
      <Suspense>
        <Library />
      </Suspense>
      <Suspense>
        <AddBookModal closeBy="library" />
      </Suspense>
    </>
  );
}
