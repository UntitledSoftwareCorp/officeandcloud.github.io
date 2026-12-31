import Image from "next/image";

const brandPath = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/brand`;

type BrandProps = { className?: string; surface?: "dark" | "light" };

export function LogoMark({ className = "h-7 w-7", surface = "dark" }: BrandProps) {
  return <Image src={`${brandPath}/as-authorized-icon-on-${surface}.svg`} alt="" aria-hidden="true" width={286} height={286} unoptimized className={`object-contain ${className}`} />;
}

export function Logo({ className = "", surface = "dark" }: BrandProps) {
  return <Image src={`${brandPath}/as-authorized-on-${surface}.svg`} alt="As Authorized" width={1768} height={286} unoptimized loading="eager" className={`block h-auto w-[200px] max-w-full object-contain ${className}`} />;
}
