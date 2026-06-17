import React from "react";
import {BrowserRouter as Router, Route, Routes} from "react-router-dom";
import {ToastContainer} from "react-toastify";
import {App as AntApp, ConfigProvider} from "antd";
import "react-toastify/dist/ReactToastify.css";
import "./App.css";

// Import components
import SideBar from "./components/Sidebar";
import sidebar_menu from "./constants/sidebar-menu";

// Import pages
import Login from "./pages/Login";
import DatabaseControl from "./pages/DatabaseControl";
import DatabaseSummary from "./pages/DatabaseSummary";
import OutOfServiceSummary from "./pages/OutOfServiceSummary";
import PatronFareCategoryMapping from "./pages/PatronFareCategoryMapping";
import Users from "./pages/Users";
import PatronAccounts from "./pages/PatronAccounts";
import AgencyAccount from "./pages/AgencyAccount";
import InvitationManagement from "./pages/InvitationManagement";
import OTP from "./pages/OTP";
import RoutesTable from "./pages/RoutesTable";
import TripsTable from "./pages/TripsTable";
import NewRequests from "./pages/NewRequests";
import ScheduledRides from "./pages/ScheduledRides";
import AgencyNodes from "./pages/AgencyNodes";
import SystemNodes from "./pages/SystemNodes";
import NodeTemplate from "./pages/NodeTemplate";
import NodesMap from "./pages/NodesMap";
import Documentation from "./pages/Documentation";

// Layout wrapper for authenticated pages
const DashboardLayout = ({children}) => {
    return (
        <div className="dashboard-container">
            <SideBar menu={sidebar_menu}/>
            <div className="dashboard-body">{children}</div>
        </div>
    );
};

function App() {
    return (
        <ConfigProvider>
            <AntApp>
                <Router>
                    <Routes>
                        {/* Public routes */}
                        <Route path="/" element={<Login/>}/>

                        {/* Protected routes with sidebar */}
                        <Route
                            path="/databaseControl"
                            element={
                                <DashboardLayout>
                                    <DatabaseControl/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/databaseSummary"
                            element={
                                <DashboardLayout>
                                    <DatabaseSummary/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/outOfServiceSummary"
                            element={
                                <DashboardLayout>
                                    <OutOfServiceSummary/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/patronFareCategoryMapping"
                            element={
                                <DashboardLayout>
                                    <PatronFareCategoryMapping/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/webusers"
                            element={
                                <DashboardLayout>
                                    <Users/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/patronAccounts"
                            element={
                                <DashboardLayout>
                                    <PatronAccounts/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/agencyAccount"
                            element={
                                <DashboardLayout>
                                    <AgencyAccount/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/invitationManagement"
                            element={
                                <DashboardLayout>
                                    <InvitationManagement/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/otp"
                            element={
                                <DashboardLayout>
                                    <OTP/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/routestable"
                            element={
                                <DashboardLayout>
                                    <RoutesTable/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/tripsTable"
                            element={
                                <DashboardLayout>
                                    <TripsTable/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/newRequests"
                            element={
                                <DashboardLayout>
                                    <NewRequests/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/scheduledRides"
                            element={
                                <DashboardLayout>
                                    <ScheduledRides/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/agencyNodes"
                            element={
                                <DashboardLayout>
                                    <AgencyNodes/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/systemNodes"
                            element={
                                <DashboardLayout>
                                    <SystemNodes/>
                                </DashboardLayout>
                            }
                        />
                        <Route
                            path="/nodeTemplate"
                            element={
                                <DashboardLayout>
                                    <NodeTemplate/>
                                </DashboardLayout>
                            }
                        />
                        <Route path="/nodesMap" element={<NodesMap/>}/>
                        <Route path="/documentation" element={<Documentation/>}/>

                        {/* 404 route */}
                        <Route
                            path="*"
                            element={
                                <div className="p-8 text-center text-danger">
                                    Page not found
                                </div>
                            }
                        />
                    </Routes>

                    <ToastContainer
                        position="top-right"
                        autoClose={3000}
                        hideProgressBar={false}
                        newestOnTop={true}
                        closeOnClick={true}
                        rtl={false}
                        pauseOnFocusLoss={true}
                        draggable={true}
                        pauseOnHover={true}
                        theme="dark"
                        closeButton={true}
                        limit={5}
                        enableMultiContainer={false}
                        style={{zIndex: 9999}}
                    />
                </Router>
            </AntApp>
        </ConfigProvider>
    );
}

export default App;
