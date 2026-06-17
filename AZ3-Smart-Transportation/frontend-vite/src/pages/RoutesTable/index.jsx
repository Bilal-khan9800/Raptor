import React, {useEffect, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import ShapePointsMapModal from "../../components/ShapePointsMapModal";
import axios from "../../utils/axios";
import {useLocation, useNavigate} from "react-router-dom";
import {Button, Checkbox, Dropdown, Input, Pagination, Select, Switch, Table, Tooltip,} from "antd";
import {toast} from "react-toastify";
import {FaCircle} from "react-icons/fa";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";

const RoutesTable = () => {
    const location = useLocation();
    const patronAccountId = location.state?.patronAccountId;
    const isPatronContext = !!patronAccountId;
    const [routesData, setRoutesData] = useState([]);
    const [selectedShapeID, setSelectedShapeID] = useState([]);
    const [selectedTripID, setSelectedTripID] = useState(null);

    const [currpage, setCurrentPage] = useState(1);
    const [totpage, setTotalPage] = useState(1);
    const [isMapModalVisible, setIsMapModalVisible] = useState(false);

    const [agencyNames, setAgencyNames] = useState([]);
    const [selectedAgencies, setSelectedAgencies] = useState([]);
    const [isAgencyFilterActive, setIsAgencyFilterActive] = useState(false);
    const [listOutOfServiceRoutes, setListOutOfServiceRoutes] = useState(false);
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false);
    const [routeSearchText, setRouteSearchText] = useState("");
    const [debouncedRouteSearchText, setDebouncedRouteSearchText] = useState("");
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();

    const truncateText = (text, maxWords = 20) => {
        if (!text) return "";
        const words = text.split(" ");
        if (words.length > maxWords) {
            return words.slice(0, maxWords).join(" ") + "...";
        }
        return text;
    };

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const handleShowMap = (record) => {
        setSelectedShapeID(record?.shapeId);
        setSelectedTripID(record?.id);
        setIsMapModalVisible(true);
    };

    const CheckLogin = async () => {
        try {
            const response = await axios.get(`/api/session/isauthenticated`);
            if (response.status === 200) {
                const alreadyLoggedIn = response.data.isAuthenticated;
                if (!alreadyLoggedIn) {
                    toast.error("You are not logged in");
                    navigate("/");
                }
            }
        } catch (error) {
            if (error.response?.status === 422 || error.response?.status === 403) {
                navigate("/");
            }
            toast.error("Server Error: " + error.message);
        }
    };

    const GetPagination = async () => {
        try {
            const response = await axios.get(`/api/route/pagecount`, {
                params: {
                    agencyIds:
                        isAgencyFilterActive && !isPatronContext
                            ? selectedAgencies.join(",")
                            : undefined,
                    listOutOfServiceRoutes: listOutOfServiceRoutes,
                    routeSearchId: debouncedRouteSearchText || undefined,
                    patronAccountId: isPatronContext ? patronAccountId : undefined,
                },
            });
            setTotalPage(response.data.routesCount);
        } catch (error) {
            if (error.response?.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const response = await axios.get(`/api/route`, {
                params: {
                    pageNumber: currpage,
                    agencyIds:
                        isAgencyFilterActive && !isPatronContext
                            ? selectedAgencies.join(",")
                            : undefined,
                    listOutOfServiceRoutes: listOutOfServiceRoutes,
                    routeSearchId: debouncedRouteSearchText || undefined,
                    patronAccountId: isPatronContext ? patronAccountId : undefined,
                },
            });
            setRoutesData(response.data.routes || []);
        } catch (error) {
            setRoutesData([]);
            if (
                error.response?.status === 403 &&
                error.response?.data?.message === "Access denied"
            ) {
                toast.error("Access denied");
            } else if (error.response?.status === 404) {
                // Don't show error for 404, just set empty data
                // This is expected when filtering returns no results
            } else if (error.response?.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else if (error.response?.status !== 404) {
                toast.error("Failed to fetch data");
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        CheckLogin();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedRouteSearchText(routeSearchText.trim());
            setCurrentPage(1);
        }, 800);

        return () => clearTimeout(timer);
    }, [routeSearchText]);

    useEffect(() => {
        GetPagination();
        fetchData();
    }, [
        currpage,
        isAgencyFilterActive,
        listOutOfServiceRoutes,
        isPatronContext,
        patronAccountId,
        debouncedRouteSearchText,
    ]);

    useEffect(() => {
        if (isPatronContext) {
            setIsAgencyFilterActive(false);
            setSelectedAgencies([]);
        }
    }, [isPatronContext]);

    useEffect(() => {
        const fetchAgencyNames = async () => {
            try {
                const response = await axios.get(`/api/agency/meta/list`, {
                    params: {showAll: true},
                });
                const list = response.data?.agencyAccountNameList ?? [];
                const names = Array.isArray(list) ? list : Object.keys(list);
                setAgencyNames(names);
            } catch (error) {
                toast.error("Failed to fetch agency names");
            }
        };
        fetchAgencyNames();
    }, []);

    useEffect(() => {
        const checkProcesses = () => {
            const is511Running = localStorage.getItem("isProcessRunning") === "true";
            const isGraphSyncRunning =
                localStorage.getItem("isGraphProcessRunning") === "true";
            const isBackupRunning =
                localStorage.getItem("isBackupProcessRunning") === "true";
            const isRestoreRunning =
                localStorage.getItem("isRestoreProcessRunning") === "true";
            setIsAnyProcessRunning(
                is511Running ||
                isGraphSyncRunning ||
                isBackupRunning ||
                isRestoreRunning,
            );
        };
        checkProcesses();
        window.addEventListener("storage", checkProcesses);
        return () => window.removeEventListener("storage", checkProcesses);
    }, []);

    const handleToggleService = async (record) => {
        try {
            const response = await axios.patch(`/api/route/${record.id}`);
            if (response.status === 200) {
                setRoutesData((prev) =>
                    prev.map((r) =>
                        r.id === record.id
                            ? {...r, isOutOfService: !r.isOutOfService}
                            : r,
                    ),
                );
                toast.success("Service status updated");
                await GetPagination();
                await fetchData();
            }
        } catch (error) {
            toast.error("Error toggling service: " + (error.message || error));
        }
    };

    const handleViewTrips = (record) => {
        navigate("/tripsTable", {
            state: {
                agencyId:
                    record.routeAccount.agencyAccountId ??
                    record.routeAccount.patronAccountId,
                agencyLogo: record.routeAccount?.agencyAccount?.agencyLogo ?? null,
                routeId: record.id,
                agencyRouteId: record.routeId,
                routeName: record.routeLongName,
            },
        });
    };

    const handleDeleteRoute = async (record) => {
        try {
            const response = await axios.delete(`/api/route/${record.id}`);
            if (response.status === 200) {
                toast.success("Route deleted successfully");
                await GetPagination();
                await fetchData();
            } else {
                toast.error("Failed to delete route");
            }
        } catch (error) {
            toast.error("Error deleting route: " + (error.message || error));
        }
    };

    const columns = [
        {
            title: "AZ3 Route ID",
            dataIndex: "id",
            key: "id",
        },
        {
            title: "Agency Route ID",
            dataIndex: "routeId",
            key: "routeId",
        },
        {
            title: "Agency Account ID",
            dataIndex: "accountId",
            key: "accountId",
            render: (id, record) => {
                const isAgencyAccount = record.routeAccount?.agencyAccountId;
                const circleColor = isAgencyAccount ? "red" : "blue";
                const text = record?.routeAccount?.agencyAccountId
                    ? record.routeAccount?.agencyAccountId
                    : record?.routeAccount?.patronAccountId;

                return (
                    <span
                        style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
            <FaCircle color={circleColor} size={4} style={{marginRight: 5}}/>
                        {text}
          </span>
                );
            },
        },
        {
            title: "Route Long Name",
            dataIndex: "routeLongName",
            key: "routeLongName",
        },
        {
            title: "Route Short Name",
            dataIndex: "routeShortName",
            key: "routeShortName",
        },
        {
            title: "Description",
            dataIndex: "routeDescription",
            key: "routeDescription",
            render: (text) => (
                <Tooltip title={text}>{truncateText(text, 10)}</Tooltip>
            ),
        },
        {
            title: "Color",
            dataIndex: "routeColor",
            key: "routeColor",
            render: (color) => (
                <Tooltip title={`#${color}`}>
                    <div
                        style={{
                            width: "40px",
                            cursor: "pointer",
                            height: "20px",
                            backgroundColor: `#${color}`,
                            border: "1px solid #ccc",
                            borderRadius: "4px",
                            display: "inline-block",
                        }}
                    ></div>
                </Tooltip>
            ),
        },
        {
            title: "Route Type",
            dataIndex: "routeType",
            key: "routeType",
        },
        {
            title: "Category",
            dataIndex: "category",
            key: "category",
            render: (text) =>
                text ? text : <span style={{color: "gray"}}>none</span>,
        },
        {
            title: "Sub-Category",
            dataIndex: "subCategory",
            key: "subCategory",
            render: (text) =>
                text ? text : <span style={{color: "gray"}}>none</span>,
        },
        {
            title: "Running Way",
            dataIndex: "runningWay",
            key: "runningWay",
            render: (text) =>
                text ? text : <span style={{color: "gray"}}>none</span>,
        },
        {
            title: "Action",
            key: "action",
            render: (text, record) => (
                <Dropdown
                    menu={{
                        items: [
                            {
                                key: "viewTrips",
                                label: "View Trips",
                                onClick: () => handleViewTrips(record),
                            },
                            {type: "divider"},
                            ...(record?.routeAccount?.patronAccountId
                                ? [
                                    {
                                        key: "deleteRoute",
                                        label: "Delete Route",
                                        onClick: () => handleDeleteRoute(record),
                                    },
                                    {type: "divider"},
                                ]
                                : []),
                            {
                                key: "toggleService",
                                disabled: isAnyProcessRunning,
                                onClick: () => handleToggleService(record),
                                label: (
                                    <div style={{display: "flex", alignItems: "center"}}>
                                        <Switch
                                            size="small"
                                            checked={!record.isOutOfService}
                                            disabled={isAnyProcessRunning}
                                            style={{marginRight: 8}}
                                        />
                                        <span>
                      {record.isOutOfService ? "Out of Service" : "In Service"}
                    </span>
                                    </div>
                                ),
                            },
                        ],
                    }}
                >
                    <Button>Actions</Button>
                </Dropdown>
            ),
        },
    ];

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Routes Table"/>
                <div className="dashboard-content-container">
                    <div
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "15px",
                            paddingTop: "15px",
                            paddingBottom: "15px",
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                gap: "12px",
                                flexWrap: "wrap",
                                alignItems: "center",
                            }}
                        >
                            <Select
                                mode="multiple"
                                maxTagCount="responsive"
                                style={{width: "100%", maxWidth: "300px", minWidth: "200px"}}
                                placeholder="Select Agencies"
                                onChange={setSelectedAgencies}
                                value={selectedAgencies}
                                disabled={isAgencyFilterActive || isPatronContext}
                            >
                                {agencyNames.map((name) => (
                                    <Select.Option key={name} value={name}>
                                        {name}
                                    </Select.Option>
                                ))}
                            </Select>
                            <Button
                                type={isAgencyFilterActive ? "default" : "primary"}
                                onClick={() => {
                                    setIsAgencyFilterActive(!isAgencyFilterActive);
                                    setCurrentPage(1);
                                }}
                                disabled={isPatronContext}
                                size="small"
                            >
                                {isAgencyFilterActive ? "Deactivate Filter" : "Activate Filter"}
                            </Button>
                            <div style={{display: "flex", gap: 0}}>
                                <Input
                                    placeholder="Search by Agency Route ID or AZ3 Route ID"
                                    value={routeSearchText}
                                    onChange={(e) => setRouteSearchText(e.target.value)}
                                    onPressEnter={() => {
                                        setDebouncedRouteSearchText(routeSearchText.trim());
                                        setCurrentPage(1);
                                    }}
                                    style={{
                                        width: "320px",
                                        height: "40px",
                                        padding: "8px 12px",
                                        borderRadius: "8px 0 0 8px",
                                        border: "1px solid #d9d9d9",
                                        fontSize: "15px",
                                        outline: "none",
                                        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                                    }}
                                />
                                <Button
                                    type="primary"
                                    onClick={() => {
                                        setDebouncedRouteSearchText(routeSearchText.trim());
                                        setCurrentPage(1);
                                    }}
                                    style={{
                                        borderRadius: "0 8px 8px 0",
                                        height: "40px",
                                        padding: "0 18px",
                                        backgroundColor: "#1677ff",
                                        borderColor: "#1677ff",
                                        color: "white",
                                        fontWeight: "500",
                                        fontSize: "15px",
                                        cursor: "pointer",
                                        transition: "all 0.3s ease",
                                    }}
                                >
                                    Search
                                </Button>
                            </div>
                            <div
                                style={{
                                    display: "flex",
                                    gap: "8px",
                                    alignItems: "center",
                                    fontSize: "12px",
                                }}
                            >
                                <FaCircle
                                    color="red"
                                    size={6}
                                    style={{marginRight: 5, flexShrink: 0}}
                                />
                                <span>Agency Account</span>
                            </div>
                            <div
                                style={{
                                    display: "flex",
                                    gap: "8px",
                                    alignItems: "center",
                                    fontSize: "12px",
                                }}
                            >
                                <FaCircle
                                    color="blue"
                                    size={6}
                                    style={{marginRight: 5, flexShrink: 0}}
                                />
                                <span>Patron Account</span>
                                <Checkbox
                                    style={{
                                        display: "flex",
                                        justifyContent: "flex-end",
                                        flex: 1,
                                    }}
                                    checked={listOutOfServiceRoutes}
                                    onChange={(e) => {
                                        setListOutOfServiceRoutes(e.target.checked);
                                        setCurrentPage(1);
                                    }}
                                >
                                    List Out of Service Routes
                                </Checkbox>
                            </div>
                        </div>
                    </div>

                    <div
                        style={{
                            height: "74vh",
                            marginTop: "0px",
                            marginBottom: "8px",
                            width: "100%",
                            overflow: "auto",
                        }}
                    >
                        <Table
                            columns={columns}
                            pagination={false}
                            scroll={{x: "max-content", y: 430}}
                            rowClassName={(record, index) =>
                                index % 2 === 0 ? "row-even" : "row-odd"
                            }
                            dataSource={routesData}
                            loading={loading}
                            size="small"
                        />
                    </div>

                    <div className="pagination-container">
                        <Pagination
                            current={currpage}
                            total={totpage}
                            showQuickJumper
                            showSizeChanger={false}
                            onChange={handlePageChange}
                        />
                    </div>
                </div>
            </div>

            <ShapePointsMapModal
                isVisible={isMapModalVisible}
                onClose={() => setIsMapModalVisible(false)}
                shapeId={selectedShapeID}
                tripId={selectedTripID}
            />
        </>
    );
};

export default RoutesTable;
