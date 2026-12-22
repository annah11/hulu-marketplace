import { PageHeader } from "@/components/ui/card";
import { ProductForm } from "@/components/seller/product-form";

export const metadata = { title: "New product" };

export default function NewProductPage() {
  return (
    <>
      <PageHeader title="New product" description="Fill in the details buyers need. You can save it as a draft." />
      <ProductForm />
    </>
  );
}
