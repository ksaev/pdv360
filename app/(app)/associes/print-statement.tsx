"use client";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintStatement() {
  return (
    <Button variant="outline" className="h-11 px-3" onClick={() => window.print()}>
      <Printer /> Imprimer
    </Button>
  );
}
