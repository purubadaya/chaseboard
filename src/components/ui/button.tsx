import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }
>(({ asChild, className = "", ...props }, ref) => {
  const Component = asChild ? Slot : "button";
  return <Component ref={ref} className={"button " + className} {...props} />;
});
Button.displayName = "Button";
