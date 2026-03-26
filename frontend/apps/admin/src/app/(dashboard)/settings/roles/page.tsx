import React from "react";
import RolesMatrixPremium from "./components/RolesMatrixPremium";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

const page = () => {
  return (
    <Can
      permission="roles.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view user management" />
        </div>
      }
    >
      <RolesMatrixPremium />
    </Can>
  );
};

export default page;
