import React, {useEffect, useState} from "react";
import axios from "../../utils/axios";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";
import {useNavigate} from "react-router-dom";
import {Button, Checkbox, Dropdown, Input, List, message, Modal, Pagination, Switch, Table,} from "antd";

function AgencyNodesOOS() {
    const [nodes, setNodes] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPageCount, setTotalPageCount] = useState(1);
    const [associationModal, setAssociationModal] = useState(false);
    const [selectedRecord] = useState(null);
    const [servicesAvailable, setServicesAvailable] = useState([]);
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false);
    const {Search} = Input;
    const [agencyNodeId, setAgencyNodeId] = useState("");

    const navigate = useNavigate();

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
        }
    };

    useEffect(() => {
        CheckLogin();
    }, []);

    const GetPagination = async (searchId = agencyNodeId) => {
        try {
            const params = {listOutOfServiceNodes: true};
            if (searchId) {
                params.idToSearch = searchId;
            }
            let response = await axios.get(
                `/api/node/agency/pagecount`,
                {params}
            );
            setTotalPageCount(response.data.nodesCount);
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    const fetchData = async (
        pageNumber = currentPage,
        searchId = agencyNodeId
    ) => {
        try {
            const params = {pageNumber, listOutOfServiceNodes: true};
            if (searchId) {
                params.idToSearch = searchId;
            }
            const response = await axios.get(
                `/api/node/agency`,
                {params}
            );
            if (response.status === 200) {
                setNodes(response.data.nodes);
            }
        } catch (error) {
            // Use setTimeout to ensure toast displays immediately
            setTimeout(() => {
                if (
                    error.response &&
                    error.response.status === 403 &&
                    error.response.data === "Access denied"
                ) {
                    toast.error("Access denied");
                } else if (error.response && error.response.status === 500) {
                    toast.error("Server Error: " + error.response.data);
                } else {
                    setNodes([]);
                    if (pageNumber === 1) {
                        toast.error("No disabled nodes found");
                    }
                }
            }, 0);
        }
    };
    const fetchSearchedData = async () => {
        try {
            let response = await axios.get(
                `/api/node/list/agency/id`,
                {
                    params: {
                        pageNumber: currentPage,
                        idToSearch: agencyNodeId,
                        listOutOfServiceNodes: true,
                    },
                }
            );
            if (response.status === 200) {
                setNodes(response.data.nodes);
            }
        } catch (error) {
            // Use setTimeout to ensure toast displays immediately
            setTimeout(() => {
                if (
                    error.response &&
                    error.response.status === 403 &&
                    error.response.data === "Access denied"
                ) {
                    toast.error("Access denied");
                } else if (error.response && error.response.status === 500) {
                    toast.error("Server Error: " + error.response.data);
                } else {
                    toast.error("Failed To Fetch Data");
                }
            }, 0);
        }
    };

    useEffect(() => {
        const loadData = async () => {
            await GetPagination();
            if (agencyNodeId) {
                await fetchSearchedData();
            } else {
                await fetchData();
            }
        };
        loadData();
    }, [agencyNodeId, currentPage]);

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
                isRestoreRunning
            );
        };
        checkProcesses();
        window.addEventListener("storage", checkProcesses);
        return () => window.removeEventListener("storage", checkProcesses);
    }, []);

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const handleShowTrips = (agencyNodeId) => {
        navigate("/tripsTable", {state: {agencyNodeId}});
    };

    const handleShowOnMap = (
        agencyAccountId,
        agencyNodeId,
        longitude,
        latitude
    ) => {
        navigate("/displayallnodes", {
            state: {agencyAccountId, agencyNodeId, longitude, latitude},
        });
    };

    const handleToggleService = async (record) => {
        try {
            const response = await axios.patch(
                `/api/node/status/agency/${record.id}`
            );
            if (response.status === 200) {
                toast.success("Service status updated");

                // Check if this was the last item on the current page
                const isLastItemOnPage = nodes.length === 1 && currentPage > 1;

                // Update pagination first
                await GetPagination(agencyNodeId);

                // If it was the last item, go to previous page
                if (isLastItemOnPage) {
                    const newPage = currentPage - 1;
                    setCurrentPage(newPage);

                    // Fetch data for the previous page
                    if (agencyNodeId) {
                        await fetchSearchedData();
                    } else {
                        await fetchData(newPage, agencyNodeId);
                    }
                } else {
                    // Normal refetch for current page
                    if (agencyNodeId) {
                        await fetchSearchedData();
                    } else {
                        await fetchData(currentPage, agencyNodeId);
                    }
                }
            }
        } catch (error) {
            toast.error("Error toggling service: " + (error.message || error));
        }
    };

    const fetchServices = async (nodeId) => {
        try {
            let response = await axios.get(
                `/api/nodeservice/options?nodeId=${nodeId}`
            );
            if (response.status === 200) {
                setServicesAvailable(response.data.nodeServices);
            }
        } catch (error) {
            if (
                error.response &&
                error.response.status === 403 &&
                error.response.data === "Access denied"
            ) {
                toast.error("Access denied");
            } else if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Failed To Fetch Data");
            }
        }
    };

    const handleCheckboxChange = async (serviceId, checked) => {
        try {
            const response = await axios.post(
                `/api/nodeservice/${
                    checked ? "add" : "remove"
                }/node/service`,
                {
                    serviceId: serviceId,
                    nodeId: selectedRecord,
                }
            );
            if (response.status === 200) {
                message.success(
                    `Service ${checked ? "added" : "removed"} successfully`
                );
                setServicesAvailable((prevServices) =>
                    prevServices.map((service) =>
                        service.serviceId === serviceId
                            ? {...service, linked: checked ? 1 : 0}
                            : service
                    )
                );
            }
        } catch (error) {
            message.error(`Failed to ${checked ? "add" : "remove"} service`);
        }
    };

    const columns = [
        {
            title: "Agency Account ID",
            dataIndex: "agencyAccountId",
            key: "agencyAccountId",
            render: (text, record) => (
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    {text}
                    {record.agencyAccount?.agencyLogo && (
                        <img
                            src={record.agencyAccount.agencyLogo}
                            alt={`${text} logo`}
                            style={{height: 32, width: "auto", marginLeft: 8}}
                        />
                    )}
                </div>
            ),
        },
        {
            title: "AZ3 Node Id",
            dataIndex: "id",
            key: "az3NodeId",
        },
        {
            title: "Agency Node Id",
            dataIndex: "agencyNodeId",
            key: "agencyNodeId",
        },
        {
            title: "Node Type",
            dataIndex: "agencyNodeType",
            key: "agencyNodeType",
        },
        {
            title: "Agency Node Name",
            dataIndex: "agencyNodeName",
            key: "agencyNodeName",
        },
        {
            title: "Node Description",
            dataIndex: "description",
            key: "description",
        },
        {
            title: "Zone",
            dataIndex: "zoneId",
            key: "zoneId",
        },
        // Update the Actions column to force re-render
        {
            title: "Actions",
            key: "actions",
            render: (text, record) => {
                const allowedTypes = ["STOP(AZ3)", "STOP(AGENCY)", "PLATFORM"];
                const isAllowed = allowedTypes.includes(record.agencyNodeType);

                // Create menu items as a function to ensure fresh state
                const getMenuItems = () => [
                    ...(isAllowed
                        ? [
                            {
                                key: "trips",
                                label: "See Agency Trips",
                                onClick: () => handleShowTrips(record.id),
                            },
                        ]
                        : []),
                    {
                        key: "map",
                        label: "Show on Map",
                        onClick: () =>
                            handleShowOnMap(
                                record.agencyAccountId,
                                record.agencyNodeId,
                                record.longitude,
                                record.latitude
                            ),
                    },
                    {type: "divider"},
                    {
                        key: "toggle",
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
                        disabled: isAnyProcessRunning,
                        onClick: () => handleToggleService(record),
                    },
                ];

                return (
                    <Dropdown
                        menu={{items: getMenuItems()}}
                        trigger={["click"]}
                        key={record.id} // Add key to force re-render
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                );
            },
        },

    ];

    return (
        <>


            <div className="mt-2 p-5 pt-0 flex flex-col gap-4">
                <Table
                    columns={columns}
                    dataSource={nodes}
                    rowKey="agencyNodeId"
                    pagination={false}
                    scroll={{
                        x: 1600,
                        y: 350,
                    }}
                    bordered
                    rowClassName={(record, index) =>
                        index % 2 === 0 ? "table-row-light" : "table-row-dark"
                    }
                />
            </div>

            <div className="pagination-container">
                <Pagination
                    current={currentPage}
                    showQuickJumper
                    total={totalPageCount}
                    showSizeChanger={false}
                    onChange={handlePageChange}
                />
            </div>
            <Modal
                title="Associate Service"
                visible={associationModal}
                onCancel={() => setAssociationModal(false)}
                footer={[
                    <Button key="cancel" onClick={() => setAssociationModal(false)}>
                        Ok
                    </Button>,
                ]}
            >
                <List
                    dataSource={servicesAvailable}
                    renderItem={(service) => (
                        <List.Item>
                            <Checkbox
                                checked={service.linked === 1}
                                onChange={(e) =>
                                    handleCheckboxChange(service.serviceId, e.target.checked)
                                }
                            >
                                {service.serviceName}
                            </Checkbox>
                        </List.Item>
                    )}
                />
            </Modal>
        </>
    );
}

export default AgencyNodesOOS;
