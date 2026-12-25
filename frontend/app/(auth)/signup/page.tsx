import { SignupForm } from "@/components/signup-form";
import { ROUTES } from "@/lib/config/env";
import { publicPageMetadata } from "@/lib/seo";

export const metadata = publicPageMetadata({
  path: ROUTES.signup,
  title: "Create your account | SmartOCR",
  description:
    "Create a SmartOCR workspace to upload scanned PDFs and images, run OCR on Khmer and English documents, and keep the results organized.",
});

export default function SignupPage() {
  return <SignupForm />;
}
