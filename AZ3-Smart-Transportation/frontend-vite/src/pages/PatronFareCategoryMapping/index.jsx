import React, {useEffect, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import axios from "../../utils/axios";
import {FcFullTrash} from "react-icons/fc";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";
import {useNavigate} from "react-router-dom";
import {Button, Pagination, Popconfirm, Table,} from "antd";

function PatronFareCategoryMapping() {
    const [fileList, setFileList] = useState([]);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [isEditModalVisible, setIsEditModalVisible] = useState(false);
    const [newUsersData, setnewUsersData] = useState([]);
    const [currpage, setCurrentPage] = useState(1);
    const [totpage, setTotalPage] = useState(1);
    const navigate = useNavigate();
    const [isProcessRunning, setIsProcessRunning] = useState(false);
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false);
    const [isBackupProcessRunning, setIsBackupProcessRunning] = useState(false);
    const [isRestoreProcessRunning, setIsRestoreProcessRunning] = useState(false);
    const [isRestoreModalVisible, setIsRestoreModalVisible] = useState(false);
    const [isImportModalVisible, setIsImportModalVisible] = useState(false);
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false);
    const [fareCategoryMappingData, setFareCategoryMappingData] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isInitializeLoading, setIsInitializeLoading] = useState(false);

    //  const cancel = () => {
    //         message.warning("P Canceled");
    //     };
    const columns = [
        {
            title: "Fare Category Mapping Id",
            dataIndex: "patronMappingCategoryId",
            key: "patronMappingCategoryId",
        },
        {
            title: "GTFS Rider Category Id",
            dataIndex: "riderCategoryId",
            key: "riderCategoryId",
        },
        {
            title: "Agency Account Id",
            dataIndex: "agencyAccountId",
            key: "agencyAccountId",
        },
        {
            title: "AZ3 Patron Fare Category",
            dataIndex: "patronFareCategory",
            key: "patronFareCategory",
        },
        {
            title: "Action",
            key: "action",
            render: (text, record) => (
                <Popconfirm
                    title="Delete"
                    description="Are you sure you want to category mapping?"
                    onConfirm={handleDeleteMapping.bind(this, record)}
                    // onCancel={cancel}
                    okText="Yes"
                    cancelText="No"
                    disabled={

                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    style={{color: "red"}}
                >
                    <Button
                        danger
                        disabled={

                            isProcessRunning ||
                            isGraphProcessRunning ||
                            isBackupProcessRunning ||
                            isRestoreProcessRunning
                        }
                        style={{color: "red"}}
                    >
                        <FcFullTrash/>
                    </Button>
                </Popconfirm>
            ),
        },
    ];

    // Add a useEffect to listen for changes in localStorage for process flags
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

    const handleDeleteMapping = async (record) => {
        try {
            const response = await axios.delete(
                `/api/fare/fareCategoryMapping/delete/${record.patronMappingCategoryId}`
            );

            if (response.status === 200) {
                toast.success("Fare Category Mapping Deleted Successfully!");

                await GetPagination(); // update total pages

                if (fareCategoryMappingData.length === 1 && currpage > 1) {
                    // Go back a page (will auto-fetch via useEffect)
                    setCurrentPage(currpage - 1);
                } else {
                    // Stay on same page and fetch data
                    await fetchData();
                }
            } else {
                toast.error("Failed to delete fare category mapping");
            }
        } catch (error) {
            toast.error("Error deleting fare category mapping");
        }
    };

    const CheckLogin = async () => {
        try {
            const response = await axios.get(
                `/api/session/isauthenticated`
            );
            if (response.status === 200) {
                const alreadyLoggedIn = response.data.isAuthenticated;
                if (!alreadyLoggedIn) {
                    toast.error("You are not logged in");
                    navigate("/");
                }
            }
        } catch (error) {
            if (error.response.status === 422 || error.response.status === 403) {
                navigate("/");
            }
            toast.error("Server Error: " + error.message);
        }
    };

    const GetPagination = async () => {
        try {
            const response = await axios.get(
                `/api/fare/fareCategoryMapping/pagecount`
            );
            setTotalPage(response?.data?.fareCategoriesCount);
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    useEffect(() => {
        GetPagination();
        fetchData();
    }, [currpage]);

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/fare/fareCategoryMapping?pageNumber=${currpage}`
            );
            if (response.status === 200) {
                setFareCategoryMappingData(response?.data?.fareCategoryMappings);
            }
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                toast.error("Error fetching the fare category mappings!");
            } else {
                if (fareCategoryMappingData.length === 0) {
                    toast.error("No data found");
                }
                setFareCategoryMappingData([]);
            }
        }
    };

    useEffect(() => {
        CheckLogin();
    }, []);

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };


    return (
        <>

            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Agency Fare Category Mapping"/>
                <div className="dashboard-content-container">
                    <div className="h-[74vh] mt-5 mb-2">
                        <Table
                            columns={columns}
                            pagination={false}
                            scroll={{
                                x: 1600,
                                y: 470,
                            }}
                            rowClassName={(record, index) =>
                                index % 2 === 0 ? "row-even" : "row-odd"
                            }
                            dataSource={fareCategoryMappingData}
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
        </>
    );
}

export default PatronFareCategoryMapping;
