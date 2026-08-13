import React from "react";
import RolesMatrix from "./components/RoleMatrix";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

const page = () => {
  return (
    <Can
      permissions={["roles.view", "settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view user management" />
        </div>
      }
    >
      <RolesMatrix />
    </Can>
  );
};

export default page;