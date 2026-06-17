import React from "react";
import DashboardHeader from "../../components/DashboardHeader";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";
import AgencyAccountsOOS from "../AgencyAccountsOutOfService";
import RoutesOOS from "../RoutesOutOfService";
import AgencyNodesOOS from "../AgencyNodesOutOfService";

function OutOfServiceSummary() {
    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Out Of Service Summary"/>
                <div className="dashboard-content-container">
                    <div className="flex flex-col gap-4 mt-4 justify-start mb-4">
            <span className="text-lg font-semibold">
              Agency Accounts Out Of Service
            </span>
                        <AgencyAccountsOOS/>

                        <span className="text-lg font-semibold">Routes Out Of Service</span>
                        <RoutesOOS/>

                        <span className="text-lg font-semibold">
              Agency Nodes Out Of Service
            </span>
                        <AgencyNodesOOS/>
                    </div>
                </div>
            </div>
        </>
    );
}

export default OutOfServiceSummary;
