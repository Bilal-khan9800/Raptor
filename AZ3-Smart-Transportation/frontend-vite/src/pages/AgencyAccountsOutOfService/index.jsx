import React, {useEffect, useState} from "react";
import axios from "../../utils/axios";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";
import {useNavigate} from "react-router-dom";
import {Button, Dropdown, Modal, Pagination, Switch, Table} from "antd";
import dayjs from 'dayjs';

function AgencyAccountsOOS() {
    const [fileList, setFileList] = useState([]);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [isEditModalVisible, setIsEditModalVisible] = useState(false);
    const [newUsersData, setnewUsersData] = useState([]);
    const [currpage, setCurrentPage] = useState(1);
    const [totpage, setTotalPage] = useState(1);
    const [uploading, setUploading] = useState(false);
    const [previewImage, setPreviewImage] = useState(null);
    const [fileListAgency, setFileListAgency] = useState([]);
    const navigate = useNavigate();
    const [newTransitUser, setNewTransitUser] = useState({
        profilePicture: "",
        password: "",
        email: "",
        clipperCode: "",
        companyName: "",
        businessAddress: "",
        ratePlanId: "",
    });
    const [agencyAccountToBeUpdated, setAgencyAccountToBeUpdated] = useState({
        transitAccountId: "",
        clipperCode: "",
        phoneNumber: "",
    });
    const [UserHistory, setUserHistory] = useState([]);
    const [UserHistoryModal, setUserHistoryModal] = useState(false);
    const [tableParams, setTableParams] = useState({
        pagination: {
            current: 1,
            pageSize: 12,
            total: 0,
        },
    });
    const [selectedRecord, setSelectedRecord] = useState(null);
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false);
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false);
    const columns = [
        {
            title: "Logo",
            dataIndex: "agencyLogo",
            key: "agencyLogo",
            render: (logo) => (
                <div className="logo-container">
                    {logo ? (
                        <img
                            src={logo}
                            alt="Agency Logo"
                            className="agency-logo"
                        />
                    ) : (
                        <div className="no-logo">No Logo</div>
                    )}
                </div>
            ),
        },
        {
            title: "Agency Account Id",
            dataIndex: "agencyAccountId",
            key: "agencyAccountId",
        },
        {
            title: "Agency Name",
            dataIndex: "agencyName",
            key: "agencyName",
        },
        {
            title: "Agency Type",
            dataIndex: "isGtfs",
            key: "isGtfs",
            render: (isGtfs) => (
                <span style={{
                    padding: "4px 12px",
                    borderRadius: "4px",
                    fontWeight: "500",
                    backgroundColor: isGtfs ? "#e6f7ff" : "#fff7e6",
                    color: isGtfs ? "#0050b3" : "#ad6800"
                }}>
                    {isGtfs ? "GTFS" : "Non GTFS"}
                </span>
            ),
        },
        {
            title: "Time Zone",
            dataIndex: ["account", "timeZone"],
            key: "timeZone",
        },
        {
            title: "Phone Number",
            dataIndex: "phoneNumber",
            key: "phoneNumber",
        },
        {
            title: "GTFS Static Last Update Date",
            dataIndex: "lastUpdatedDate",
            key: "lastUpdatedDate",
            render: (text) => {
                return dayjs(text)
                    .tz('America/Los_Angeles')
                    .format('MMMM D, YYYY hh:mm:ss A');
            }
        },
        {
            title: "Action",
            key: "action",
            render: (text, record) => (
                <>
                    <Dropdown
                        menu={{
                            items: [
                                {
                                    key: "viewUsers",
                                    label: "View Users",
                                    onClick: () => handleViewUsers(record),
                                },
                                {type: 'divider'},
                                {
                                    key: 'toggleService',
                                    disabled: isAnyProcessRunning,
                                    onClick: () => handleToggleService(record),
                                    label: (
                                        <div style={{display: 'flex', alignItems: 'center'}}>
                                            <Switch
                                                size="small"
                                                checked={!record.isOutOfService}
                                                disabled={isAnyProcessRunning}
                                                style={{marginRight: 8}}
                                            />
                                            <span>{record.isOutOfService ? 'Out of Service' : 'In Service'}</span>
                                        </div>
                                    )
                                }
                            ],
                        }}
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                </>
            ),
        },
    ];
    const userHistoryColumns = [
        {
            title: "Origin City",
            dataIndex: "originCity",
            key: "originCity",
        },
        {
            title: "Origin Address",
            dataIndex: "originAddress",
            key: "originAddress",
        },
        {
            title: "Destination City",
            dataIndex: "destinationCity",
            key: "destinationCity",
        },
        {
            title: "Destination Address",
            dataIndex: "destinationAddress",
            key: "destinationAddress",
        },
        {
            title: "Departure Time",
            dataIndex: "departureTime",
            key: "departureTime",
        },
        {
            title: "Status",
            dataIndex: "status",
            key: "status",
        },
        {
            title: "Resource Type",
            dataIndex: "resourceType",
            key: "resourceType",
        },
    ];

    const handleFileChange = ({file, fileList}) => {
        setFileList(fileList);

        if (file.status === "removed") {
            setAgencyAccountToBeUpdated({
                ...agencyAccountToBeUpdated,
                agencyAccountImage: null,
            });
            setPreviewImage(null);
        } else if (file.status === "uploading") {
            const reader = new FileReader();
            reader.onload = () => {
                const base64String = reader.result;
                setAgencyAccountToBeUpdated({
                    ...agencyAccountToBeUpdated,
                    agencyAccountImage: base64String,
                });
                setPreviewImage(base64String)
            };
            reader.readAsDataURL(file.originFileObj);
        }
    };

    useEffect(() => {
        if (agencyAccountToBeUpdated.agencyAccountImage) {
            setFileListAgency([
                {
                    uid: "-1",
                    name: `${agencyAccountToBeUpdated.transitAccountId}-logo.png`,
                    status: "done",
                    url: agencyAccountToBeUpdated.agencyAccountImage,
                },
            ]);
        } else {
            setFileListAgency([]);
        }
    }, [agencyAccountToBeUpdated.agencyAccountImage]);

    const customRequest = ({file, onSuccess}) => {
        setTimeout(() => {
            onSuccess("ok");
        }, 0);
    };

    const handleViewUsers = (record) => {
        navigate(`/webusers?accountId=${record.account.accountId}&type=agency`);
    };

    const handleViewResources = (record) => {
        navigate(
            `/driveresources?accountId=${record.account.accountId}&type=transit`
        );
    };

    const handleViewHistory = async (record, pageNumber) => {
        try {
            const response = await axios.get(
                `/api/user/history?pageNumber=${pageNumber}&accountId=${record.account.accountId}`
            );
            if (response.status === 200) {
                setSelectedRecord(record);
                setUserHistory(response.data.routeHistory);
                setTableParams({
                    ...tableParams,
                    pagination: {
                        ...tableParams.pagination,
                        current: pageNumber,
                        total: response.data.pageCount * 12,
                    },
                });
                setUserHistoryModal(true);
            }
        } catch (error) {
            // console.error("Error fetching User History", error);
        }
    };

    const handleTableChange = (pagination) => {
        handleViewHistory(selectedRecord, pagination);
    };

    const handleChange = ({fileList}) => {
        setFileList(fileList);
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
        }
    };

    const GetPagination = async () => {
        try {
            const response = await axios.get(
                `/api/agency/pagecount`,
                {params: {listOutOfServiceAccounts: true}}
            );
            setTotalPage(response?.data?.agencyAccountsCount);
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    useEffect(() => {
        const loadData = async () => {
            await GetPagination();
            await fetchData();
        };
        loadData();
    }, [currpage]);

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/agency?pageNumber=${currpage}&listOutOfServiceAccounts=true`
            );
            if (response.status === 200) {
                setnewUsersData(response?.data?.agencyAccounts);
            }
        }
            // } catch (error) {
            //     if (error.response && error.response.status !== 404) {
            //         toast.error("Error fetching the agency accounts!");
            //     } else {
            //         if (newUsersData.length === 0) {
            //             toast.error("No disabled agency account found");
            //         }
            //         setnewUsersData([]);
            //     }
            // }
        catch (error) {
            setnewUsersData([])
            // Use setTimeout to ensure toast displays immediately
            setTimeout(() => {
                if (
                    error.response &&
                    error.response.status === 403 &&
                    error.response.data.message === 'Access denied'
                ) {
                    toast.error('Access denied')
                } else if (
                    error.response &&
                    error.response.status === 404 &&
                    error.response.data.message === 'No Agency Account Found'
                ) {
                    toast.error('No disabled agency account found')
                } else if (error.response && error.response.status === 500) {
                    toast.error('Server Error: ' + error.response.data)
                } else {
                    toast.error('Failed to fetch data')
                }
            }, 0);
        }
    };

    useEffect(() => {
        CheckLogin();
    }, []);

    useEffect(() => {
        const checkProcesses = () => {
            const is511Running = localStorage.getItem('isProcessRunning') === 'true';
            const isGraphSyncRunning = localStorage.getItem('isGraphProcessRunning') === 'true';
            const isBackupRunning = localStorage.getItem('isBackupProcessRunning') === 'true';
            const isRestoreRunning = localStorage.getItem('isRestoreProcessRunning') === 'true';
            setIsAnyProcessRunning(is511Running || isGraphSyncRunning || isBackupRunning || isRestoreRunning);
        };
        checkProcesses();
        window.addEventListener('storage', checkProcesses);
        return () => window.removeEventListener('storage', checkProcesses);
    }, []);

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const showModal = () => {
        setIsModalVisible(true);
    };

    const handleCancel = () => {
        setIsModalVisible(false);
        setIsEditModalVisible(false);
        setUserHistoryModal(false);
    };

    const handleEditClick = (record) => {
        setAgencyAccountToBeUpdated({
            transitAccountId: record.agencyAccountId,
            clipperCode: record.clipperCode,
            phoneNumber: record.phoneNumber,
            agencyAccountImage: record.agencyLogo,
        });
        setIsEditModalVisible(true);
    };

    const handleDeleteClick = async (record) => {
        try {
            const response = await axios.delete(
                `/api/transit/${record?.transitAccountId}`
            );

            if (response.status === 200) {
                toast.success("User deleted successfully");
                fetchData();
            } else {
                toast.error(response.message);
                fetchData();
            }
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                toast.error("error deleting the user!");
            }
            fetchData();
        }
    };

    const handleToggleService = async (record) => {
        try {
            const response = await axios.patch(
                `/api/agency/status/${record.agencyAccountId}`
            );
            if (response.status === 200) {
                toast.success("Service status updated");

                // Check if this was the last item on the current page
                const isLastItemOnPage = newUsersData.length === 1 && currpage > 1;

                // Update pagination first
                await GetPagination();

                // If it was the last item, go to previous page
                if (isLastItemOnPage) {
                    const newPage = currpage - 1;
                    setCurrentPage(newPage);

                    // Fetch data for the previous page
                    await fetchData(newPage);
                } else {
                    // Normal refetch for current page
                    await fetchData(currpage);
                }

                setnewUsersData(prev =>
                    prev.map(r =>
                        r.agencyAccountId === record.agencyAccountId
                            ? {...r, isOutOfService: !r.isOutOfService}
                            : r
                    )
                );
            }
        } catch (error) {
            toast.error("Error toggling service: " + (error.message || error));
        }
    };

    const handleAddUser = async () => {
        try {
            setUploading(true);
            let profileBase64 = "";
            if (fileList.length > 0) {
                profileBase64 = await convertImageToBase64(fileList[0].originFileObj);
            }
            const response = await axios.post(
                `/api/transit`,
                {
                    profilePicture: profileBase64,
                    password: newTransitUser.password,
                    email: newTransitUser.email,
                    clipperCode: newTransitUser.clipperCode,
                    companyName: newTransitUser.companyName,
                    businessAddress: newTransitUser.businessAddress,
                    ratePlanId: newTransitUser.ratePlanId,
                }
            );
            if (response.status === 201) {
                toast.success("Transit user created successfully");
            } else {
                toast.error("Failed to create Transit user");
            }
        } catch (error) {
            toast.error(error);
        } finally {
            setUploading(false);
            setNewTransitUser({
                profilePicture: "",
                password: "",
                email: "",
                clipperCode: "",
                companyName: "",
                businessAddress: "",
                ratePlanId: "",
            });
            setFileList([]);
            setIsModalVisible(false);
            fetchData();
        }
    };

    const handleEditTransitAccount = async () => {
        try {
            const response = await axios.patch(
                `/api/agency/${agencyAccountToBeUpdated.transitAccountId}`,
                {
                    agencyLogo: previewImage,
                }
            );
            if (response.status === 200) {
                toast.success(
                    `Agency logo Updated Successfully for Agency: ${agencyAccountToBeUpdated.transitAccountId}`
                );
            } else {
                toast.error("Failed to upload logo");
            }
        } catch (error) {
            toast.error(error);
        } finally {
            setAgencyAccountToBeUpdated({
                transitAccountId: "",
                clipperCode: "",
                phoneNumber: "",
            });
            setIsEditModalVisible(false);
            fetchData();
        }
    };

    const convertImageToBase64 = (imageFile) => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                resolve(e.target.result);
            };
            reader.readAsDataURL(imageFile);
        });
    };

    return (
        <>

            <div className="mt-2 p-5 pt-0 flex flex-col gap-4">
                <Table
                    columns={columns}
                    pagination={false}
                    scroll={{
                        x: 1600,
                        y: 350,
                    }}
                    rowClassName={(record, index) =>
                        index % 2 === 0 ? "row-even" : "row-odd"
                    }
                    dataSource={newUsersData}
                />
            </div>
            <Modal
                title={"User History"}
                open={UserHistoryModal}
                onCancel={handleCancel}
                onOk={handleCancel}
                width={900}
            >
                <Table
                    columns={userHistoryColumns}
                    pagination={{
                        ...tableParams.pagination,
                        onChange: handleTableChange,
                    }}
                    rowClassName={(record, index) =>
                        index % 2 === 0 ? "row-even" : "row-odd"
                    }
                    dataSource={UserHistory}
                />
            </Modal>
            <div className="pagination-container">
                <Pagination
                    current={currpage}
                    total={totpage}
                    showQuickJumper
                    showSizeChanger={false}
                    onChange={handlePageChange}
                />
            </div>

        </>
    );
}

export default AgencyAccountsOOS;