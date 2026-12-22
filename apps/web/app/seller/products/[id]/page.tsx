import { EditProductView } from "@/components/seller/edit-product-view";

export const metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditProductView id={id} />;
}
