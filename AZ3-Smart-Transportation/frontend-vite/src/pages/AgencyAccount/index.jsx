import React, {useEffect, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import axios from "../../utils/axios";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {useNavigate} from "react-router-dom";
import "./styles.css";
import {Button, Checkbox, Dropdown, Input, Modal, Pagination, Switch, Table, Upload,} from "antd";
import {UploadOutlined} from "@ant-design/icons";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

dayjs.extend(utc);
dayjs.extend(timezone);

function AgencyAccount() {
    const [isEditModalVisible, setIsEditModalVisible] = useState(false);
    const [isLogoEditModalVisible, setIsLogoEditModalVisible] = useState(false);
    const [isSavingAgencyEdit, setIsSavingAgencyEdit] = useState(false);
    const [isSavingLogoEdit, setIsSavingLogoEdit] = useState(false);
    const [logoFileToUpload, setLogoFileToUpload] = useState(null);
    const [fileListAgency, setFileListAgency] = useState([]);
    const [previewImage, setPreviewImage] = useState(null);
    const [newUsersData, setNewUsersData] = useState([]);
    const [currpage, setCurrentPage] = useState(1);
    const [totpage, setTotalPage] = useState(1);
    const [listOutOfServiceAccounts, setListOutOfServiceAccounts] = useState(
        () => {
            const saved = localStorage.getItem("listOutOfServiceAccounts");
            return saved !== null ? JSON.parse(saved) : false;
        },
    );
    const navigate = useNavigate();
    const [agencyAccountToBeUpdated, setAgencyAccountToBeUpdated] = useState({
        transitAccountId: "",
        phoneNumber: "",
        email: "",
        isOutOfService: false,
        isGtfs: false,
        agencyAccountImage: null,
    });
    const [logoEditingAgency, setLogoEditingAgency] = useState({
        transitAccountId: "",
        agencyAccountImage: null,
    });
    const [logoFileList, setLogoFileList] = useState([]);
    const [logoPreviewImage, setLogoPreviewImage] = useState(null);
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false);

    const columns = [
        {
            title: "Logo",
            dataIndex: "agencyLogo",
            key: "agencyLogo",
            align: "center",
            render: (logo, record) => (
                <div
                    className="logo-container"
                    style={{cursor: "pointer"}}
                    onClick={() => handleLogoEditClick(record)}
                >
                    {logo ? (
                        <img
                            src={logo}
                            alt="Agency Logo"
                            className="agency-logo"
                            style={{maxWidth: "50px", maxHeight: "50px"}}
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
                <span
                    style={{
                        padding: "4px 12px",
                        borderRadius: "4px",
                        fontWeight: "500",
                        backgroundColor: isGtfs ? "#e6f7ff" : "#fff7e6",
                        color: isGtfs ? "#0050b3" : "#ad6800",
                    }}
                >
          {isGtfs ? "511" : "Non 511"}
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
            title: "Email",
            key: "email",
            render: (_, record) => record.account?.users?.[0]?.email || "N/A",
        },
        {
            title: "GTFS Static Last Update Date",
            dataIndex: "lastUpdatedDate",
            key: "lastUpdatedDate",
            render: (text) => {
                if (!text) return "N/A";
                return dayjs(text)
                    .tz("America/Los_Angeles")
                    .format("MMMM D, YYYY hh:mm:ss A");
            },
        },
        {
            title: "Action",
            key: "action",
            render: (text, record) => (
                <>
                    <Dropdown
                        menu={{
                            items: [
                                ...(record.isGtfs
                                    ? []
                                    : [
                                        {
                                            key: "edit",
                                            label: "Edit Agency Details",
                                            onClick: () => handleEditClick(record),
                                        },
                                    ]),
                                {
                                    key: "viewUsers",
                                    label: "View Users",
                                    onClick: () => handleViewUsers(record),
                                },
                                {type: "divider"},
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
                        {record.isOutOfService
                            ? "Out of Service"
                            : "In Service"}
                      </span>
                                        </div>
                                    ),
                                },
                            ],
                        }}
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                </>
            ),
        },
    ];

    const handleViewUsers = (record) => {
        navigate(`/webusers?accountId=${record.account?.accountId}&type=agency`);
    };

    const handleLogoEditClick = (record) => {
        setLogoEditingAgency({
            transitAccountId: record.agencyAccountId,
            agencyAccountImage: null,
        });
        setLogoPreviewImage(null);
        setLogoFileList([]);
        setLogoFileToUpload(null);
        setIsLogoEditModalVisible(true);
    };

    const handleEditClick = (record) => {
        setAgencyAccountToBeUpdated({
            transitAccountId: record.agencyAccountId,
            phoneNumber: record.phoneNumber,
            email: record.account?.users?.[0]?.email || "",
            isOutOfService: !!record.isOutOfService,
            isGtfs: !!record.isGtfs,
            agencyAccountImage: record.agencyLogo || null,
        });
        setPreviewImage(record.agencyLogo || null);
        setFileListAgency(
            record.agencyLogo
                ? [
                    {
                        uid: "-1",
                        name: `${record.agencyAccountId}-logo.png`,
                        status: "done",
                        url: record.agencyLogo,
                    },
                ]
                : [],
        );
        setIsEditModalVisible(true);
    };

    const handleFileChange = ({file, fileList}) => {
        setFileListAgency(fileList);

        if (file.status === "removed") {
            setAgencyAccountToBeUpdated((prev) => ({
                ...prev,
                agencyAccountImage: null,
            }));
            setPreviewImage(null);
        } else if (file.originFileObj) {
            const reader = new FileReader();
            reader.onload = () => {
                const base64String = reader.result;
                setAgencyAccountToBeUpdated((prev) => ({
                    ...prev,
                    agencyAccountImage: base64String,
                }));
                setPreviewImage(base64String);
            };
            reader.readAsDataURL(file.originFileObj);
        }
    };

    const handleLogoFileChange = ({file, fileList}) => {
        const latestFileList = fileList.slice(-1);
        setLogoFileList(latestFileList);

        if (file.status === "removed" || latestFileList.length === 0) {
            setLogoFileToUpload(null);
            return;
        }

        const selectedFile = latestFileList[0]?.originFileObj || null;
        if (selectedFile) {
            setLogoFileToUpload(selectedFile);
        }
    };

    const handleToggleService = async (record) => {
        try {
            const response = await axios.patch(
                `/api/agency/status/${record.agencyAccountId}`,
            );
            if (response.status === 200) {
                setNewUsersData((prev) =>
                    prev.map((r) =>
                        r.agencyAccountId === record.agencyAccountId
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
            const response = await axios.get(`/api/agency/pagecount`, {
                params: {listOutOfServiceAccounts: listOutOfServiceAccounts},
            });
            setTotalPage(response?.data?.agencyAccountsCount);
        } catch (error) {
            if (error.response?.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/agency?pageNumber=${currpage}&listOutOfServiceAccounts=${listOutOfServiceAccounts}`,
            );
            if (response.status === 200) {
                setNewUsersData(response?.data?.agencyAccounts);
            }
        } catch (error) {
            if (error.response?.status !== 404) {
                toast.error("Error fetching the agency accounts!");
            } else {
                if (newUsersData.length === 0) {
                    toast.error("No agency accounts found!");
                }
                setNewUsersData([]);
            }
        }
    };

    useEffect(() => {
        GetPagination();
        fetchData();
    }, [currpage, listOutOfServiceAccounts]);

    useEffect(() => {
        CheckLogin();
    }, []);

    useEffect(() => {
        const savedFilter = localStorage.getItem("listOutOfServiceAccounts");
        if (savedFilter !== null) {
            setListOutOfServiceAccounts(JSON.parse(savedFilter));
        }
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

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const handleCancel = () => {
        setIsEditModalVisible(false);
        setAgencyAccountToBeUpdated({
            transitAccountId: "",
            phoneNumber: "",
            email: "",
            isOutOfService: false,
            isGtfs: false,
            agencyAccountImage: null,
        });
        setPreviewImage(null);
        setFileListAgency([]);
    };

    const handleLogoCancelModal = () => {
        setIsLogoEditModalVisible(false);
        setLogoEditingAgency({
            transitAccountId: "",
            agencyAccountImage: null,
        });
        setLogoFileList([]);
        setLogoPreviewImage(null);
        setLogoFileToUpload(null);
    };

    const handleEditTransitAccount = async () => {
        try {
            setIsSavingAgencyEdit(true);
            const payload = {
                phoneNumber: agencyAccountToBeUpdated.phoneNumber,
                email: agencyAccountToBeUpdated.email,
                isOutOfService: agencyAccountToBeUpdated.isOutOfService,
            };

            const response = await axios.patch(
                `/api/agency/details/${agencyAccountToBeUpdated.transitAccountId}`,
                payload,
            );
            if (response.status === 200) {
                toast.success(
                    `Agency details updated successfully for Agency: ${agencyAccountToBeUpdated.transitAccountId}`,
                );
            } else {
                toast.error("Failed to update agency details");
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                error.message ||
                "Failed to update agency details",
            );
        } finally {
            setIsSavingAgencyEdit(false);
            setAgencyAccountToBeUpdated({
                transitAccountId: "",
                phoneNumber: "",
                email: "",
                isOutOfService: false,
                isGtfs: false,
                agencyAccountImage: null,
            });
            setPreviewImage(null);
            setFileListAgency([]);
            setIsEditModalVisible(false);
            fetchData();
        }
    };

    const handleSaveLogo = async () => {
        try {
            const selectedFile = logoFileList?.[0]?.originFileObj || logoFileToUpload;

            if (!selectedFile) {
                toast.error("Please select an image before saving");
                return;
            }

            setIsSavingLogoEdit(true);

            const logoData = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(new Error("Failed to read image file"));
                reader.readAsDataURL(selectedFile);
            });

            const payload = {
                agencyLogo: logoData,
            };

            const response = await axios.patch(
                `/api/agency/${logoEditingAgency.transitAccountId}`,
                payload,
            );
            if (response.status === 200) {
                toast.success(
                    `Agency logo updated successfully for Agency: ${logoEditingAgency.transitAccountId}`,
                );

                // Always refetch from backend so the table reflects persisted DB data.
                await fetchData();
            } else {
                toast.error("Failed to update agency logo");
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                error.message ||
                "Failed to update agency logo",
            );
        } finally {
            setIsSavingLogoEdit(false);
            setLogoEditingAgency({
                transitAccountId: "",
                agencyAccountImage: null,
            });
            setLogoPreviewImage(null);
            setLogoFileList([]);
            setLogoFileToUpload(null);
            setIsLogoEditModalVisible(false);
        }
    };

    const handleRemoveLogo = async () => {
        try {
            setIsSavingLogoEdit(true);

            const response = await axios.patch(
                `/api/agency/${logoEditingAgency.transitAccountId}`,
                {agencyLogo: null},
            );

            if (response.status === 200) {
                toast.success(
                    `Agency logo removed successfully for Agency: ${logoEditingAgency.transitAccountId}`,
                );
                await fetchData();
            } else {
                toast.error("Failed to remove agency logo");
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                error.message ||
                "Failed to remove agency logo",
            );
        } finally {
            setIsSavingLogoEdit(false);
            setLogoEditingAgency({
                transitAccountId: "",
                agencyAccountImage: null,
            });
            setLogoPreviewImage(null);
            setLogoFileList([]);
            setLogoFileToUpload(null);
            setIsLogoEditModalVisible(false);
        }
    };

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Agency Accounts"/>
                <div className="dashboard-content-container">
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            alignItems: "center",
                            paddingTop: "15px",
                            paddingBottom: "15px",
                        }}
                    >
                        <Checkbox
                            checked={listOutOfServiceAccounts}
                            onChange={(e) => {
                                const val = e.target.checked;
                                setListOutOfServiceAccounts(val);
                                localStorage.setItem(
                                    "listOutOfServiceAccounts",
                                    JSON.stringify(val),
                                );
                                setCurrentPage(1);
                            }}
                        >
                            List Out of Service Agency Accounts
                        </Checkbox>
                    </div>

                    <Modal
                        title="Edit Agency Details"
                        open={isEditModalVisible}
                        onCancel={handleCancel}
                        onOk={handleEditTransitAccount}
                        confirmLoading={isSavingAgencyEdit}
                        okText="Save Changes"
                        destroyOnClose
                    >
                        <div style={{display: "flex", flexDirection: "column", gap: 16}}>
                            <div>
                                <div style={{marginBottom: 6, fontWeight: 500}}>
                                    Phone Number
                                </div>
                                <Input
                                    value={agencyAccountToBeUpdated.phoneNumber}
                                    onChange={(e) =>
                                        setAgencyAccountToBeUpdated((prev) => ({
                                            ...prev,
                                            phoneNumber: e.target.value,
                                        }))
                                    }
                                    placeholder="Enter phone number"
                                />
                            </div>

                            <div>
                                <div style={{marginBottom: 6, fontWeight: 500}}>Email</div>
                                <Input
                                    type="email"
                                    value={agencyAccountToBeUpdated.email}
                                    onChange={(e) =>
                                        setAgencyAccountToBeUpdated((prev) => ({
                                            ...prev,
                                            email: e.target.value,
                                        }))
                                    }
                                    placeholder="Enter agency user email"
                                />
                            </div>

                            <div style={{display: "flex", alignItems: "center", gap: 12}}>
                                <Switch
                                    checked={agencyAccountToBeUpdated.isOutOfService}
                                    onChange={(checked) =>
                                        setAgencyAccountToBeUpdated((prev) => ({
                                            ...prev,
                                            isOutOfService: checked,
                                        }))
                                    }
                                />
                                <span style={{fontWeight: 500}}>
                  {agencyAccountToBeUpdated.isOutOfService
                      ? "Out of Service"
                      : "In Service"}
                </span>
                            </div>
                        </div>
                    </Modal>

                    <Modal
                        title={null}
                        open={isLogoEditModalVisible}
                        onCancel={handleLogoCancelModal}
                        footer={[
                            <div
                                key="logo-save-footer"
                                style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    width: "100%",
                                }}
                            >
                                <Button
                                    onClick={handleSaveLogo}
                                    loading={isSavingLogoEdit}
                                    style={{
                                        backgroundColor: "#111111",
                                        borderColor: "#111111",
                                        color: "#ffffff",
                                        minWidth: 110,
                                        height: 40,
                                        fontWeight: 600,
                                    }}
                                >
                                    Save
                                </Button>
                            </div>,
                        ]}
                        destroyOnClose
                    >
                        <div
                            style={{
                                width: 300,
                                margin: "0 auto",
                                display: "flex",
                                flexDirection: "column",
                                gap: 14,
                                paddingTop: 4,
                            }}
                        >
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "1fr 1fr",
                                    gap: 10,
                                    alignItems: "stretch",
                                }}
                            >
                                <div style={{flex: 1}}>
                                    <Upload
                                        fileList={logoFileList}
                                        beforeUpload={() => false}
                                        onChange={handleLogoFileChange}
                                        maxCount={1}
                                        showUploadList={false}
                                        disabled={isSavingLogoEdit}
                                        style={{width: "100%"}}
                                    >
                                        <Button
                                            type="primary"
                                            icon={<UploadOutlined/>}
                                            block
                                            style={{height: 40, fontWeight: 600}}
                                        >
                                            Browse
                                        </Button>
                                    </Upload>
                                </div>
                                <Button
                                    onClick={handleRemoveLogo}
                                    loading={isSavingLogoEdit}
                                    style={{
                                        width: "100%",
                                        height: 40,
                                        fontWeight: 600,
                                        backgroundColor: "#d9363e",
                                        borderColor: "#d9363e",
                                        color: "#ffffff",
                                    }}
                                >
                                    Remove
                                </Button>
                            </div>
                            {logoFileList?.[0]?.name ? (
                                <div
                                    style={{
                                        fontSize: 14,
                                        color: "#1f1f1f",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}
                                >
                                    {logoFileList[0].name}
                                </div>
                            ) : null}
                        </div>
                    </Modal>

                    <Table
                        columns={columns}
                        pagination={false}
                        rowClassName={(record, index) =>
                            index % 2 === 0 ? "row-even" : "row-odd"
                        }
                        dataSource={newUsersData}
                        scroll={{x: "max-content"}}
                        size="small"
                    />

                    <div className="pagination-container">
                        <Pagination
                            current={currpage}
                            total={totpage}
                            onChange={handlePageChange}
                        />
                    </div>
                </div>
            </div>
        </>
    );
}

export default AgencyAccount;
