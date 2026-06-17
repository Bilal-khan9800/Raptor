import React, {useEffect, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import {FcFullTrash} from "react-icons/fc";
import axios from "../../utils/axios";
import {useNavigate} from "react-router-dom";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {FaCircle, FaDatabase, FaMoneyBill, FaProjectDiagram, FaRegFileAlt} from "react-icons/fa"; // import file icon
import "./styles.css";
import {
    Button,
    Card,
    Checkbox,
    ColorPicker,
    Dropdown,
    Input,
    Menu,
    message,
    Modal,
    Popconfirm,
    Select,
    Space,
    Switch,
    Tooltip,
    Upload,
} from "antd";
import {
    DeleteOutlined,
    DownloadOutlined,
    DownOutlined,
    MinusCircleOutlined,
    PlusOutlined,
    UploadOutlined,
    UserAddOutlined,
} from "@ant-design/icons";
import io from "socket.io-client";
import {IoSearchOutline, IoSettingsOutline} from "react-icons/io5";
import {GoDatabase} from "react-icons/go";
import {IoMdInformationCircleOutline} from "react-icons/io";

function DatabaseControl() {
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState([]);
    const [originalData, setOriginalData] = useState([]);
    const [paginatedData, setPaginatedData] = useState([]);
    const [searchResults, setSearchResults] = useState([]);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [uploadTableName, setUploadTableName] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isInitializeLoading, setIsInitializeLoading] = useState(false);
    const [csvData, setCsvData] = useState(null);
    const [logFilesName, setLogFilesName] = useState([]);

    const [uploadStatus, setUploadStatus] = useState(null);

    const [intervalId, setIntervalId] = useState(null);

    const [agencies, setAgencies] = useState([]);
    const [selectedAgencies, setSelectedAgencies] = useState([]);
    const [showAgencyList, setShowAgencyList] = useState(false);

    const [nonGtfsAgencies, setNonGtfsAgencies] = useState([]);

    const [newAgencyData, setNewAgencyData] = useState([]);

    const [isAddAgencyModalVisible, setIsAddAgencyModalVisible] = useState(false);

    const [isProcessRunning, setIsProcessRunning] = useState(false);
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false);
    const [isBackupProcessRunning, setIsBackupProcessRunning] = useState(false);
    const [isRestoreProcessRunning, setIsRestoreProcessRunning] = useState(false);
    const [isRestoreModalVisible, setIsRestoreModalVisible] = useState(false);
    const [isImportModalVisible, setIsImportModalVisible] = useState(false);
    const [restoreFile, setRestoreFile] = useState(null);
    const [isRestoreLoading, setIsRestoreLoading] = useState(false);
    const [fileList, setFileList] = useState([]);
    const [transferWaitTime, setTransferWaitTime] = useState(0);
    const [hubNodeDistance, setHubNodeDistance] = useState(0);
    const [rideOnDemandTriggerDistanceThreshold, setRideOnDemandTriggerDistanceThreshold] = useState(0);
    const [timeQualityThreshold, setTimeQualityThreshold] = useState(0);
    const [maxLowestCostMatchingResults, setMaxLowestCostMatchingResults] = useState(0);
    const [debounceTimer, setDebounceTimer] = useState(null);

    // Manual GTFS upload state
    const [isManualUploadModalVisible, setIsManualUploadModalVisible] =
        useState(false);
    const [manualUploadFileList, setManualUploadFileList] = useState([]);
    const [isManualUploadLoading, setIsManualUploadLoading] = useState(false);

    // Manual DB Control state
    const [activeManualType, setActiveManualType] = useState(null);
    const [manualContent, setManualContent] = useState("");
    const [originalManualContent, setOriginalManualContent] = useState("");
    const [isManualContentLoading, setIsManualContentLoading] = useState(false);
    const [isManualContentUpdating, setIsManualContentUpdating] = useState(false);

    // Add Agency state
    const [agencyData, setAgencyData] = useState({
        newAgencyName: "",
        newAgencyIdentifier: "",
        nodeMapping: [{type: null, hasStation: null, nodeType: ""}],
        color: "#000000",
        isGtfs: false,
    });

    const [existingColors, setExistingColors] = useState([]);
    const [existingColorMap, setExistingColorMap] = useState({});
    const [similarColors, setSimilarColors] = useState([]);
    const [isAddAgencyLoading, setIsAddAgencyLoading] = useState(false);

    // Invitation management state
    const [inviteMobile, setInviteMobile] = useState("");
    const [inviteEmail, setInviteEmail] = useState("");
    const [isInviteModalVisibleLocal, setIsInviteModalVisibleLocal] =
        useState(false);
    const [inviteFileList, setInviteFileList] = useState([]);
    const [isBatchInviteModalVisibleLocal, setIsBatchInviteModalVisibleLocal] =
        useState(false);
    const [inviteMessageTemplate, setInviteMessageTemplate] = useState("");
    const {TextArea} = Input;

    // Invite user handler
    const showInviteModalLocal = () => setIsInviteModalVisibleLocal(true);
    const handleInviteCancelLocal = () => setIsInviteModalVisibleLocal(false);
    const handleInviteUserLocal = async () => {
        if (!inviteMobile) {
            toast.error("Mobile number is required");
            return;
        }
        if (inviteEmail && !/^\S+@\S+\.\S+$/.test(inviteEmail)) {
            toast.error("Please enter a valid email address");
            return;
        }
        try {
            const payload = {mobile: inviteMobile, email: inviteEmail};
            const response = await axios.post("/api/userInvitation/invite", payload);
            if (response.status === 200) {
                toast.success("Invitation sent successfully");
                setInviteMobile("");
                setInviteEmail("");
                setIsInviteModalVisibleLocal(false);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || "Failed to send invitation");
        }
    };

    // Batch invite handler
    const showBatchInviteModalLocal = () =>
        setIsBatchInviteModalVisibleLocal(true);
    const handleBatchInviteCancelLocal = () =>
        setIsBatchInviteModalVisibleLocal(false);
    const handleBatchInviteUsersLocal = async () => {
        if (inviteFileList.length === 0) {
            toast.error("Please select a CSV file to upload");
            return;
        }
        try {
            const formData = new FormData();
            formData.append("userInvitations", inviteFileList[0]);
            const response = await axios.post(
                "/api/userInvitation/invite/batch",
                formData,
                {headers: {"Content-Type": "multipart/form-data"}}
            );
            if (response.status === 200) {
                toast.success("Batch invitations sent successfully");
                setInviteFileList([]);
                setIsBatchInviteModalVisibleLocal(false);
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Failed to send batch invitations"
            );
        }
    };

    // Upload props for batch invite
    const inviteUploadProps = {
        accept: ".csv",
        beforeUpload: (file) => {
            setInviteFileList([file]);
            return false;
        },
        onRemove: () => setInviteFileList([]),
        fileList: inviteFileList,
    };

    // Add Node Template states and handlers below
    // Node Template states
    const [isAddNodeTemplateModalVisible, setIsAddNodeTemplateModalVisible] =
        useState(false);
    const [description, setDescription] = useState("");
    const [riderTransitTime, setRiderTransitTime] = useState("");
    const [driverTransitTime, setDriverTransitTime] = useState("");
    const [priority, setPriority] = useState("");
    const [isBatchImportModalVisible, setIsBatchImportModalVisible] =
        useState(false);
    const [importFileList, setImportFileList] = useState([]);
    // Node Template handlers
    const showAddNodeTemplateModal = () => setIsAddNodeTemplateModalVisible(true);
    const handleAddNodeTemplateCancel = () => {
        setIsAddNodeTemplateModalVisible(false);
        setDescription("");
        setRiderTransitTime("");
        setDriverTransitTime("");
        setPriority("");
    };
    const handleAddNodeTemplate = async () => {
        if (!description || !riderTransitTime || !driverTransitTime || !priority) {
            toast.error("Please fill all fields");
            return;
        }
        try {
            const data = {
                description,
                riderTransitTime: Number(riderTransitTime),
                driverTransitTime: Number(driverTransitTime),
                priority: Number(priority),
            };
            const response = await axios.post("/api/nodeTemplate", data);
            if (response.status === 200) {
                toast.success("Node template added successfully");
            }
            setDescription("");
            setRiderTransitTime("");
            setDriverTransitTime("");
            setPriority("");
            setIsAddNodeTemplateModalVisible(false);
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Failed to add node template"
            );
        }
    };
    const showBatchImportModal = () => setIsBatchImportModalVisible(true);
    const handleBatchImportCancel = () => {
        setIsBatchImportModalVisible(false);
        setImportFileList([]);
    };
    const handleBatchImport = async () => {
        if (importFileList.length === 0) {
            toast.error("Please select a CSV file to upload");
            return;
        }
        try {
            const formData = new FormData();
            formData.append("file", importFileList[0]);
            const response = await axios.post(
                "/api/nodeTemplate/batch/import",
                formData,
                {headers: {"Content-Type": "multipart/form-data"}}
            );
            if (response.status === 200) {
                toast.success("Batch import successful");
            }
            setImportFileList([]);
            setIsBatchImportModalVisible(false);
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Failed to batch import templates"
            );
        }
    };
    const importUploadProps = {
        accept: ".csv",
        beforeUpload: (file) => {
            setImportFileList([file]);
            return false;
        },
        onRemove: () => setImportFileList([]),
        fileList: importFileList,
    };

    // Freeze Sync Operations toggle state
    const [freezeSync, setFreezeSync] = useState(false);

    const showModal = (tableName) => {
        setUploadTableName(tableName);
        setIsModalVisible(true);
    };

    const sanitizeText = (text) => {
        if (!text) return "";
        return text.replace(/\u2013|\u2014/g, "-").replace(/[^\x00-\x7F]/g, "");
    };

    // Fetch initial freeze status on mount
    useEffect(() => {
        const fetchFreezeStatus = async () => {
            try {
                const response = await axios.get("/api/summary/sync/freeze/status");
                const frozen = response.data.areSyncOperationsFrozen;
                setFreezeSync(frozen);
            } catch (error) {
                // console.error('Error fetching freeze status:', error);
            }
        };
        fetchFreezeStatus().then();
    }, []);

    useEffect(() => {
        let socket;
        const initialize = async () => {
            // Initialize other process states from localStorage
            const savedState = localStorage.getItem("isProcessRunning");
            if (savedState) {
                setIsProcessRunning(savedState === "true");
            }
            const savedGraphState = localStorage.getItem("isGraphProcessRunning");
            if (savedGraphState) {
                setIsGraphProcessRunning(savedGraphState === "true");
            }
            const savedBackupState = localStorage.getItem("isBackupProcessRunning");
            if (savedBackupState) {
                setIsBackupProcessRunning(savedBackupState === "true");
            }
            const savedRestoreState = localStorage.getItem("isRestoreProcessRunning");
            if (savedRestoreState) {
                setIsRestoreProcessRunning(savedRestoreState === "true");
            }

            socket = io(
                import.meta.env.VITE_PUBLIC_URL_WEB_SOCKET || "http://localhost:4000",
                {
                    withCredentials: true,
                }
            );

            socket.on("511ProcessStatus", (data) => {
                const isRunning = !(
                    data.message === "" || data.message.toLowerCase() === "completed"
                );

                // Update both state and localStorage
                setIsProcessRunning(isRunning);
                localStorage.setItem("isProcessRunning", isRunning.toString());

                if (isRunning) {
                    toast.info(`Database operation: ${data.message}`, {
                        autoClose: false,
                        toastId: "process-status",
                    });
                } else {
                    localStorage.removeItem("isProcessRunning");
                    toast.dismiss("process-status");
                    if (data.message.toLowerCase() === "completed") {
                        toast.success("Database operation completed successfully");
                        // Refresh data after completion
                        fetchData();
                        fetchLogFilesName();
                        socket.emit("511Process");
                    }
                }
            });

            socket.on("graphSyncProcessStatus", (data) => {
                // console.log("data2", data)
                const isRunning = !(
                    data.message === "" || data.message.toLowerCase() === "completed"
                );

                // Update both state and localStorage
                setIsGraphProcessRunning(isRunning);
                localStorage.setItem("isGraphProcessRunning", isRunning.toString());

                if (isRunning) {
                    toast.info(`Graph sync operation: ${data.message}`, {
                        autoClose: false,
                        toastId: "graph-sync-status",
                    });
                } else {
                    localStorage.removeItem("isGraphProcessRunning"); // Clear when done
                    toast.dismiss("graph-sync-status");
                    if (data.message.toLowerCase() === "completed") {
                        toast.success("Graph sync completed successfully");
                        // Refresh data after completion
                        fetchData();
                        fetchLogFilesName();
                        socket.emit("graphSyncProcess");
                    }
                }
            });

            socket.on("backupProcessStatus", (data) => {
                // console.log("data3", data)
                const isRunning = !(
                    data.message === "" || data.message.toLowerCase() === "completed"
                );

                setIsBackupProcessRunning(isRunning);
                localStorage.setItem("isBackupProcessRunning", isRunning.toString());

                if (isRunning) {
                    toast.info(`Backup operation: ${data.message}`, {
                        autoClose: false,
                        toastId: "backup-status",
                    });
                } else {
                    localStorage.removeItem("isBackupProcessRunning");
                    toast.dismiss("backup-status");
                    if (data.message.toLowerCase() === "completed") {
                        toast.success("Backup completed successfully");
                        // Refresh data after completion
                        fetchData();
                        fetchLogFilesName();
                        socket.emit("backupProcess");
                    }
                }
            });

            socket.on("restoreProcessStatus", (data) => {
                const isRunning = !(
                    data.message === "" || data.message.toLowerCase() === "completed"
                );
                setIsRestoreProcessRunning(isRunning);
                localStorage.setItem("isRestoreProcessRunning", isRunning.toString());

                if (isRunning) {
                    toast.info(`Restore operation: ${data.message}`, {
                        autoClose: false,
                        toastId: "restore-status",
                    });
                } else {
                    localStorage.removeItem("isRestoreProcessRunning");
                    toast.dismiss("restore-status");
                    if (data.message.toLowerCase() === "completed") {
                        toast.success("Restore completed successfully");
                        fetchData();
                        fetchLogFilesName();
                        socket.emit("restoreProcess");
                    }
                }
            });

            // Initial connection and status check
            socket.emit("511Process");
            socket.emit("511ProcessStatus");
            socket.emit("graphSyncProcess");
            socket.emit("graphSyncProcessStatus");
            socket.emit("backupProcess");
            socket.emit("backupProcessStatus");
            socket.emit("restoreProcess");
            socket.emit("restoreProcessStatus");
        };
        initialize().then((r) => {
        });
        return () => {
            if (socket) socket.disconnect();
        };
    }, []);

    const clearDataBase = async () => {
        try {
            setIsLoading(true);
            const response = await axios.get(
                "/api/gtfs/database/clear"
                // {
                //   headers: {
                //     Cookies: Cookies.get("sessionToken"),
                //   },
                // }
            );
            if (response.status === 200) {
                toast.info("Clearing Database in process.", {
                    autoClose: false,
                    toastId: "process-status",
                });
            }
        } catch (error) {
            // console.error("Error Clearing Database:", error);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error(error.response.data.message || "Error Clearing Database");
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handlePurgeGraphDatabase = async () => {
        try {
            setIsGraphProcessRunning(true);
            await axios.delete(`/api/summary/database/graph/purge`);
            toast.success("Graph database purge initiated");
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Error initiating graph database purge"
            );
        } finally {
            setIsGraphProcessRunning(false);
        }
    };

    // Manual GTFS upload handlers
    const showManualUploadModal = () => {
        setIsManualUploadModalVisible(true);
        setManualUploadFileList([]);
    };

    const handleManualUploadCancel = () => {
        setIsManualUploadModalVisible(false);
        setManualUploadFileList([]);
    };

    const handleManualUpload = async () => {
        if (manualUploadFileList.length === 0) {
            toast.error("Please select a ZIP file to upload");
            return;
        }

        const formData = new FormData();
        // The file can be either the file object directly or wrapped in originFileObj
        const fileToUpload =
            manualUploadFileList[0].originFileObj || manualUploadFileList[0];
        formData.append("file", fileToUpload);

        try {
            setIsManualUploadLoading(true);
            const response = await axios.post(`/api/gtfs/manual`, formData, {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            });

            if (response.status === 200) {
                toast.success(
                    `ZIP file uploaded successfully! Agency: ${response.data.agencyId}. GTFS sync process started.`
                );
                setIsManualUploadModalVisible(false);
                setManualUploadFileList([]);
            }
        } catch (error) {
            console.error("Manual upload error:", error);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data.message);
            } else {
                toast.error(
                    error.response?.data?.message || "Error uploading ZIP file"
                );
            }
        } finally {
            setIsManualUploadLoading(false);
        }
    };

    const manualUploadProps = {
        onRemove: (file) => {
            const index = manualUploadFileList.indexOf(file);
            const newFileList = manualUploadFileList.slice();
            newFileList.splice(index, 1);
            setManualUploadFileList(newFileList);
        },
        beforeUpload: (file) => {
            // Only allow ZIP files
            const isZip =
                file.type === "application/zip" || file.name.endsWith(".zip");
            if (!isZip) {
                toast.error("You can only upload ZIP files!");
                return Upload.LIST_IGNORE;
            }
            // Only allow one file at a time
            setManualUploadFileList([file]);
            return false; // Prevent auto upload
        },
        fileList: manualUploadFileList,
        maxCount: 1,
    };

    const fetchManualContent = async (type) => {
        if (!type) return;
        try {
            setIsManualContentLoading(true);
            const response = await axios.get(`/api/dbControlManual/${type}`);
            const content = response.data;
            setManualContent(content.manualContent);
            setOriginalManualContent(content.manualContent);
        } catch (error) {
            toast.error("Failed to fetch manual content");
            console.error(error);
        } finally {
            setIsManualContentLoading(false);
        }
    };

    const handleUpdateManualContent = async () => {
        if (!activeManualType) return;
        try {
            setIsManualContentUpdating(true);
            await axios.post(`/api/dbControlManual/${activeManualType}`, {
                manualContent: manualContent,
            });
            toast.success("Content updated successfully");
            setOriginalManualContent(manualContent);
            setActiveManualType(null);
        } catch (error) {
            toast.error("Failed to update content");
            console.error(error);
        } finally {
            setIsManualContentUpdating(false);
        }
    };

    useEffect(() => {
        if (activeManualType) {
            fetchManualContent(activeManualType);
        }
    }, [activeManualType]);

    const initializeDataBase = async () => {
        try {
            setIsInitializeLoading(true);
            const agenciesString = selectedAgencies
                .map((agency) => `${agency}`)
                .join(",");
            const response = await axios.get(`/api/gtfs/database/initialize`, {
                params: {
                    agenciesList: agenciesString,
                },
            });
            if (response.status === 200) {
                toast.info("Database initialization in process");
            }
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error(
                    error.response.data.message || "Error initializing Database"
                );
            }
        } finally {
            setIsInitializeLoading(false);
        }
    };

    const fetchAgencies = async () => {
        try {
            const response = await axios.get("/api/agency/meta/list", {
                params: {
                    showAll: false,
                    fetchColor: false,
                    fetchAgencyType: true,
                    fetchName: true,
                },
            });

            const agencyData = response.data.agencyAccountNameList;

            const agencyNames = Object.entries(agencyData).filter(
                ([key, value]) => value.agencyName !== "AZ"
            );
            // .map(([key, value]) => value.agencyName);

            setAgencies(agencyNames);
            console.log(agencyData);
        } catch (error) {
            toast.error("Error fetching agencies");
        }
    };

    const fetchNonGtfsAgencies = async () => {
        try {
            const response = await axios.get("/api/agency/meta/list", {
                params: {
                    showAll: false,
                    fetchColor: false,
                    fetchAgencyType: true,
                    fetchName: true,
                    fetchGTFSOnly: true,
                },
            });

            console.log(response);
            const nonGtfsagencyData = response.data.agencyAccountNameList;
            console.log(nonGtfsagencyData);
            const nonGtfsagencyNames = Object.entries(nonGtfsagencyData).filter(
                ([key, value]) => value.agencyName !== "AZ"
            );
            // .map(([key, value]) => value.agencyName);
            console.log(nonGtfsagencyNames);
            setNonGtfsAgencies(nonGtfsagencyNames);
            console.log(nonGtfsAgencies);
        } catch (error) {
            toast.error("Error fetching agencies");
        }
    };

    // Separate call for Add Agency card colors
    const fetchAgencyMetaColors = async () => {
        try {
            const response = await axios.get(`/api/agency/meta/list`, {
                params: {showAll: true, fetchColor: true},
            });
            const data = response.data.agencyAccountNameList || {};
            const colorMap = Object.fromEntries(
                Object.entries(data)
                    .map(([name, meta]) => [name, meta?.color])
                    .filter(([, color]) => typeof color === "string")
            );
            setExistingColorMap(colorMap);
            setExistingColors(Object.values(colorMap));
        } catch (error) {
            // ignore silently for color palette
        }
    };

    useEffect(() => {
        fetchAgencies();
        fetchNonGtfsAgencies();
        fetchAgencyMetaColors();
    }, []);

    // Color utility functions
    const hexToRgb = (hex) => {
        let bigint = parseInt(hex.slice(1), 16);
        return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
    };

    const colorDistance = (rgb1, rgb2) => {
        return Math.sqrt(
            Math.pow(rgb1[0] - rgb2[0], 2) +
            Math.pow(rgb1[1] - rgb2[1], 2) +
            Math.pow(rgb1[2] - rgb2[2], 2)
        );
    };

    const existingColorsRgb = existingColors.map(hexToRgb);

    const isColorTooSimilar = (newColor) => {
        const newRgb = hexToRgb(newColor);
        return existingColorsRgb.some(
            (existingRgb) => colorDistance(newRgb, existingRgb) < 50
        );
    };

    const handleColorChange = (colorObj) => {
        const newColor = colorObj.toHexString();
        setAgencyData((prev) => ({...prev, color: newColor}));

        const newRgb = hexToRgb(newColor);
        const similar = existingColors.filter((existingHex, idx) => {
            const existingRgb = existingColorsRgb[idx];
            return colorDistance(newRgb, existingRgb) < 50;
        });
        setSimilarColors(similar);
    };

    const handleColorBlur = () => {
        // Warning is now shown inline below the color picker
    };

    const options = logFilesName.map((file) => ({
        label: file,
        value: file,
        dropdownRender: () => (
            <div className="flex justify-between items-center p-2">
                <span className="w-[200px] truncate">{file}</span>
                <Space>
                    <Button
                        icon={<DownloadOutlined/>}
                        onClick={() => handleDownload(file)}
                    />
                    <Button
                        danger
                        icon={<DeleteOutlined/>}
                        onClick={() => handleDelete(file)}
                    />
                </Space>
            </div>
        ),
    }));

    const handleSelectAllAgencies = (checked) => {
        if (checked) {
            setSelectedAgencies(agencies.map((a) => a[0]));
        } else {
            setSelectedAgencies([]);
        }
    };


    const agencyDropdownContent = (
        <div
            className="agency-list-container"
            style={{
                padding: "12px",
                maxHeight: "300px",
                overflow: "auto",
                width: "220px",
                background: "white",
                boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                borderRadius: "4px",
            }}
        >
            <div className="flex justify-start items-center mb-3">
                <Button
                    disabled={
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    type="primary"
                    size="small"
                    onClick={() => {
                        if (selectedAgencies.length > 0) {
                            initializeDataBase();
                        } else {
                            message.warning("Please select at least one agency");
                        }
                    }}
                >
                    Initialize/Sync Selected
                </Button>
            </div>
            <div className="mb-3">
                <Checkbox
                    disabled={
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    onChange={(e) => handleSelectAllAgencies(e.target.checked)}
                    checked={selectedAgencies.length === agencies?.length}
                    indeterminate={
                        selectedAgencies.length > 0 &&
                        selectedAgencies.length < agencies?.length
                    }
                >
                    Select All
                </Checkbox>
            </div>
            {agencies?.map((agency) => (
                <div key={agency[0]} className="flex items-center h-8">
                    <Checkbox
                        disabled={
                            isProcessRunning ||
                            isGraphProcessRunning ||
                            isBackupProcessRunning ||
                            isRestoreProcessRunning
                        }
                        value={agency[0]}
                        onChange={(e) => {
                            if (e.target.checked) {
                                setSelectedAgencies((prev) => [...prev, agency[0]]);
                            } else {
                                setSelectedAgencies((prev) =>
                                    prev.filter((a) => a !== agency[0])
                                );
                            }
                        }}
                        checked={selectedAgencies.includes(agency[0])}
                    >
                        {`${agency[1]["agencyName"]}-${agency[0]}`}
                    </Checkbox>
                </div>
            ))}
        </div>
    );

    useEffect(() => {
        const storedStatus = localStorage.getItem("uploadStatus");
        if (storedStatus) {
            setUploadStatus(JSON.parse(storedStatus));
        }
        // checkBatchImportStatus();
    }, []);

    const handleCancel = () => {
        setIsModalVisible(false);
    };

    const navigate = useNavigate();
    const CheckLogin = async () => {
        try {
            const response = await axios.get(
                `/api/session/isauthenticated`
                // {
                //   headers: {
                //     Cookies: Cookies.get("sessionToken"),
                //   },
                // }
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
            // console.error(error);
            toast.error("Server Error: " + error.message);
        }
    };

    useEffect(() => {
        CheckLogin();
    }, []);

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/summary/database/statistics`
                // {
                //   headers: {
                //     Cookies: Cookies.get("sessionToken"),
                //   },
                // }
            );
            setOriginalData(response.data.dbTableStatistics);
            setPaginatedData(response.data.dbTableStatistics);
        } catch (error) {
            // console.error("Error fetching table stats:", error);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching table stats");
            }
        }
    };

    const fetchLogFilesName = async () => {
        try {
            const response = await axios.get(
                `/api/summary/database/get-log-files-name`
            );
            setLogFilesName(response.data.logFiles);
        } catch (error) {
            // console.error("Error fetching table stats:", error);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error fetching table stats");
            }
        }
    };

    useEffect(() => {
        fetchData();
        fetchLogFilesName();
    }, []);

    const handleDownload = async (fileName) => {
        try {
            const response = await axios.get(
                `/api/summary/database/download-log-file`,
                {
                    params: {fileName},
                    responseType: "blob",
                }
            );

            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.download = fileName;
            link.click();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            message.error(`Error downloading ${fileName}`);
        }
    };

    const handleDelete = async (fileName) => {
        try {
            await axios.delete(`/api/summary/database/delete-log-file`, {
                params: {
                    fileName: fileName,
                },
            });
            message.success(`Deleted: ${fileName}`);
            setLogFilesName((prev) => prev.filter((file) => file !== fileName));
        } catch (error) {
            message.error(`Error deleting ${fileName}`);
        }
    };

    const handleDeleteTable = async (tableName) => {
        try {
            // const purgeList = [tableName];
            const response = await axios.delete(
                `/api/summary/database/${tableName}`
                // {
                //   purgeTableList: purgeList,
                // },
                // {
                //   headers: {
                //     Cookies: Cookies.get("sessionToken"),
                //   },
                // }
            );
            if (response.status === 200) {
                toast.success("Table Enteries Purged successfully!");
                fetchData();
            }
        } catch (error) {
            // console.error("Error Purging Table Enteries:", error);

            if (error.response && error.response.status === 400) {
                toast.error("Failed to Purge Table Enteries");
            } else if (
                error.response &&
                error.response.status === 403 &&
                error.response.data === "Only Super Admin can perform this operation"
            ) {
                toast.error("Only Super Admin can perform this operation");
            } else if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error("Error Purging Table Enteries");
            }
        }
    };
    const cancel = () => {
        message.warning("Purge Canceled");
    };

    useEffect(() => {
        const calculatePagination = () => {
            const itemsPerPage = 5; // Number of items per page
            const pageCount = Math.ceil(originalData.length / itemsPerPage);
            const newPagination = Array.from(
                {length: pageCount},
                (_, index) => index + 1
            );
            setPagination(newPagination);
        };

        // <<<<<<< export/ImportFare-2025-07-07
        calculatePagination();
    }, [originalData]);

    // Search
    const handleSearch = (event) => {
        const searchTerm = event.target.value.toLowerCase();
        setSearch(searchTerm);

        if (searchTerm === "") {
            const itemsPerPage = 5; // Number of items per page
            const pageCount = Math.ceil(originalData.length / itemsPerPage);
            const newPagination = Array.from(
                {length: pageCount},
                (_, index) => index + 1
            );
            setPagination(newPagination);

            const startIndex = (page - 1) * itemsPerPage;
            const endIndex = startIndex + itemsPerPage;
            const slicedData = originalData.slice(startIndex, endIndex);
            setPaginatedData(slicedData);
            setSearchResults([]); // Reset search results
        } else {
            const searchResults = originalData.filter((item) =>
                item.name.toLowerCase().includes(searchTerm)
            );
            const itemsPerPage = 5; // Number of items per page
            const pageCount = Math.ceil(searchResults.length / itemsPerPage);
            const newPagination = Array.from(
                {length: pageCount},
                (_, index) => index + 1
            );
            setPagination(newPagination);

            setPaginatedData(searchResults.slice(0, itemsPerPage));
            setSearchResults(searchResults);
            setPage(1);
        }
    };

    const handleUpload = (data, fileInfo) => {
        // console.log(data);
        // Process the CSV data here
        // After processing:

        setCsvData(data);
    };

    // Change Page
    const handleChangePage = (newPage) => {
        setPage(newPage);
    };
    const handleOnDrop = (data, fileInfo, tableName) => {
    };

    const handleOnError = (err, file, inputElem, reason) => {
        // console.log(err);
    };
    useEffect(() => {
        const itemsPerPage = 5; // Number of items per page
        const startIndex = (page - 1) * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        const slicedData = originalData.slice(startIndex, endIndex);
        setPaginatedData(slicedData);
    }, [page, originalData]);

    useEffect(() => {
        const itemsPerPage = 5; // Number of items per page
        const startIndex = (page - 1) * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        let slicedData = [];

        if (search === "") {
            slicedData = originalData.slice(startIndex, endIndex);
        } else {
            slicedData = searchResults.slice(startIndex, endIndex);
        }

        setPaginatedData(slicedData);
    }, [page, originalData, search, searchResults]);
    const columns = [
        {
            title: "Name",
            dataIndex: "name",
            key: "name",
        },
        {
            title: "Number of Rows",
            dataIndex: "count",
            key: "count",
        },
        {
            title: "Storage Consumption",
            dataIndex: "usage",
            key: "usage",
            render: (text) => `${text} Bytes`,
        },
        {
            title: "Purge",
            dataIndex: "name",
            key: "purge",
            render: (text) => {
                const restrictedNames = ["users", "sessions", "roles"];
                const isRestricted = restrictedNames.includes(text);

                const handleDelete = () => {
                    if (!isRestricted) {
                        handleDeleteTable(text);
                    }
                };
                return (
                    <Popconfirm
                        title="Delete"
                        description="Are you sure you want to purge this table of all its contents?"
                        onConfirm={handleDelete}
                        onCancel={cancel}
                        okText="Yes"
                        cancelText="No"
                        disabled={
                            isRestricted ||
                            isProcessRunning ||
                            isGraphProcessRunning ||
                            isBackupProcessRunning ||
                            isRestoreProcessRunning
                        }
                        style={{color: isRestricted ? "black" : "red"}}
                    >
                        <Button
                            danger
                            disabled={
                                isRestricted ||
                                isProcessRunning ||
                                isGraphProcessRunning ||
                                isBackupProcessRunning ||
                                isRestoreProcessRunning
                            }
                            style={{color: isRestricted ? "black" : "red"}}
                        >
                            <FcFullTrash/>
                        </Button>
                    </Popconfirm>
                );
            },
        },
    ];

    // Add Agency handlers
    const handleAddAgencyCancel = () => {
        setAgencyData({
            newAgencyName: "",
            newAgencyIdentifier: "",
            nodeMapping: [{type: null, hasStation: null, nodeType: ""}],
            color: "#000000",
            isGtfs: false,
        });
        setSimilarColors([]);
    };

    const handleTypeChange = (value, index) => {
        const newNodeMapping = [...agencyData.nodeMapping];
        let node = {...newNodeMapping[index], type: value};

        if (value === "1") {
            node.hasStation = false;
            node.nodeType = "STATION";
        } else if (value === "2") {
            node.hasStation = true;
            node.nodeType = "ENTRANCE/EXIT";
        } else if (value === "3") {
            node.hasStation = true;
            node.nodeType = "GENERIC";
        } else {
            node.hasStation = null;
            node.nodeType = "";
        }

        newNodeMapping[index] = node;
        setAgencyData({...agencyData, nodeMapping: newNodeMapping});
    };

    const handleHasStationChange = (value, index) => {
        const newNodeMapping = [...agencyData.nodeMapping];
        newNodeMapping[index] = {
            ...agencyData.nodeMapping[index],
            hasStation: value,
            nodeType: "",
        };
        setAgencyData({...agencyData, nodeMapping: newNodeMapping});
    };

    const getNodeTypeOptions = (type, hasStation) => {
        if (type === "1") return [{value: "STATION", label: "STATION"}];
        if (type === "2")
            return [{value: "ENTRANCE/EXIT", label: "ENTRANCE/EXIT"}];
        if (type === "3") return [{value: "GENERIC", label: "GENERIC"}];

        if (["", "0"].includes(type)) {
            if (hasStation) {
                return [
                    {value: "PLATFORM", label: "PLATFORM"},
                    {value: "STOP(AGENCY)", label: "STOP(AGENCY)"},
                    {value: "STOP(AZ3)", label: "STOP(AZ3)"},
                ];
            } else {
                return [
                    {value: "STOP(AGENCY)", label: "STOP(AGENCY)"},
                    {value: "STOP(AZ3)", label: "STOP(AZ3)"},
                ];
            }
        }

        return [];
    };

    const isRowComplete = (node) => {
        return (
            node.type !== null &&
            node.type !== undefined &&
            node.hasStation !== null &&
            node.nodeType !== ""
        );
    };

    const canAddNewRow = () => {
        return (
            agencyData.nodeMapping.length < 7 &&
            agencyData.nodeMapping.every(isRowComplete)
        );
    };

    const addRow = () => {
        if (canAddNewRow()) {
            setAgencyData({
                ...agencyData,
                nodeMapping: [
                    ...agencyData.nodeMapping,
                    {type: null, hasStation: null, nodeType: ""},
                ],
            });
        }
    };

    const removeRow = (index) => {
        const newNodeMapping = agencyData.nodeMapping.filter((_, i) => i !== index);
        setAgencyData({...agencyData, nodeMapping: newNodeMapping});
    };

    const isCombinationUsed = (type, hasStation) => {
        return agencyData.nodeMapping.some(
            (node) => node.type === type && node.hasStation === hasStation
        );
    };

    const getHasStationOptions = (type, index) => {
        const options = [
            {value: false, label: "No"},
            {value: true, label: "Yes"},
        ];

        if (["", "0"].includes(type)) {
            const usedValues = agencyData.nodeMapping
                .filter((node, i) => i !== index && node.type === type)
                .map((node) => node.hasStation);

            return options.filter((option) => !usedValues.includes(option.value));
        }

        return options;
    };

    const getTypeOptions = (index) => {
        const baseOptions = [
            {value: null, label: "Select Type"},
            {value: "", label: "Blank"},
            {value: "0", label: "0"},
            {value: "1", label: "1"},
            {value: "2", label: "2"},
            {value: "3", label: "3"},
        ];

        return baseOptions.filter((option) => {
            if (option.value === null) return true;
            if (["1", "2", "3"].includes(option.value)) {
                return !agencyData.nodeMapping.some(
                    (node) => node.type === option.value
                );
            }
            if (["", "0"].includes(option.value)) {
                const currentNode = agencyData.nodeMapping[index];
                return (
                    currentNode.type === option.value ||
                    !isCombinationUsed(option.value, currentNode.hasStation)
                );
            }
            return true;
        });
    };

    const handleAddAgency = async () => {
        try {
            const payload = {
                agencyName: agencyData.newAgencyName,
                nodeMapping: agencyData.nodeMapping,
                agencyColor: agencyData.color !== "#000000" ? agencyData.color : null,
                isGtfs: agencyData.isGtfs,
                agencyIdentifier: agencyData.newAgencyIdentifier,
            };

            const response = await axios.post(`/api/summary/agency/mapping`, payload);

            toast.success(response.data.message);
            handleAddAgencyCancel();

            // Refresh agency lists without full page reload
            await fetchAgencies();
            await fetchAgencyMetaColors();
        } catch (error) {
            toast.error(error.response?.data?.message || "Failed to add agency");
        }
    };

    const handleGraphSync = async () => {
        try {
            setIsGraphProcessRunning(true);
            const response = await axios.get(`/api/gtfs/database/graph/sync`);
            if (response.status === 200) {
                toast.info("Graph sync process started", {
                    autoClose: false,
                    toastId: "graph-sync-status",
                });
            }
        } catch (error) {
            setIsGraphProcessRunning(false);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error(
                    error.response?.data?.message || "Error starting graph sync process"
                );
            }
        }
    };

    const handleBackupNode = async () => {
        try {
            setIsBackupProcessRunning(true);
            const response = await axios.get(`/api/summary/database/node/backup`);
            if (response.status === 200) {
                toast.info("Node backup process started", {
                    autoClose: false,
                    toastId: "backup-status",
                });
            }
        } catch (error) {
            setIsBackupProcessRunning(false);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error(
                    error.response?.data?.message || "Error starting node backup process"
                );
            }
        }
    };

    // Handler to restore nodes from backup file
    const handleRestoreNodes = async () => {
        setIsRestoreProcessRunning(true);
        if (!restoreFile) {
            message.warning("Please select a backup file to restore");
            setIsRestoreProcessRunning(false);
            return;
        }
        const formData = new FormData();
        formData.append("file", restoreFile);
        try {
            setIsRestoreLoading(true);
            const response = await axios.post(
                `/api/summary/database/node/restore`,
                formData,
                {headers: {"Content-Type": "multipart/form-data"}}
            );
            if (response.status === 200) {
                toast.info("Node restore process started", {
                    autoClose: false,
                    toastId: "restore-status",
                });
            }
        } catch (error) {
            setIsRestoreProcessRunning(false);
            message.error(error.response?.data?.message || "Error restoring nodes");
        } finally {
            setIsRestoreLoading(false);
            setIsRestoreModalVisible(false);
            setRestoreFile(null);
        }
    };
    const restoreUploadProps = {
        accept: ".json",
        beforeUpload: (file) => {
            setRestoreFile(file);
            return false;
        },
        onRemove: () => {
            setRestoreFile(null);
        },
        fileList: restoreFile ? [restoreFile] : [],
    };

    // Menu for backup and restore actions
    const nodeMenu = (
        <Menu>
            <Menu.Item key="backupNodes">
                <Button
                    onClick={handleBackupNode}
                    disabled={
                        isLoading ||
                        isInitializeLoading ||
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    loading={isBackupProcessRunning}
                    className="w-full"
                >
                    Backup Nodes
                </Button>
            </Menu.Item>
            <Menu.Item key="restoreNodes">
                <Button
                    onClick={() => setIsRestoreModalVisible(true)}
                    disabled={
                        isLoading ||
                        isInitializeLoading ||
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    loading={isRestoreProcessRunning}
                    className="w-full"
                >
                    Restore Nodes
                </Button>
            </Menu.Item>
        </Menu>
    );

    // Handler to export fare mapping
    const handleExportFareMapping = async () => {
        try {
            const response = await axios.get(`/api/fare/export`);

            // const records = response.data.records;
            //
            // if (!records || records.length === 0) {
            //   console.warn("No records found to export.");
            //   return;
            // }
            // const headers = [
            //   "Rider Category Id",
            //   "Rider Description",
            //   "Agency Account Id",
            // ];
            // const csvRows = [];
            // csvRows.push(headers.join(","));
            //
            // for (const record of records) {
            //   const row = [
            //     record.RiderCategoryID,
            //     `"${sanitizeText(record.RiderDescription)}"`,
            //     record.AgencyAccountID,
            //   ];
            //   csvRows.push(row.join(","));
            // }
            //
            // const csvContent = csvRows.join("\n");
            // const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
            // const url = URL.createObjectURL(blob);
            // const link = document.createElement("a");
            // link.setAttribute("href", url);
            // link.setAttribute("download", "Rider Category Mapping.csv");
            // document.body.appendChild(link);
            // link.click();
            // document.body.removeChild(link);
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.download = "fare-category-mapping.csv";
            link.click();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.log("Error exporting fare mapping:", error);
        }
    };

    const uploadProps = {
        accept: ".csv", // Restrict to CSV files
        beforeUpload: (file) => {
            // Validate file type
            if (!file.name.endsWith(".csv")) {
                message.error("Please upload a CSV file");
                return false;
            }
            // Limit to one file
            setFileList([file]);
            return false; // Prevent automatic upload
        },
        fileList,
        onRemove: () => {
            setFileList([]);
        },
    };

    // Handler to import fare mapping
    //const handleImportFareMapping = async (file) => {
    const handleImportFareMapping = async () => {
        if (fileList.length === 0) {
            message.error("Please select a CSV file to upload");
            return;
        }

        const formData = new FormData();
        formData.append("csvFile", fileList[0]); // Append file to FormData

        try {
            setIsImportModalVisible(false); // Close modal before upload
            //  message.loading({ content: "Uploading file...", key: "upload" });

            const response = await axios.post(`/api/fare/import`, formData, {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            });

            toast.success("Fare mapping imported successfully");
            await fetchData();
            console.log("Import response:", response.data);
        } catch (error) {
            console.error("Error importing fare mapping:", error);
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            } else {
                toast.error(
                    error.response?.data?.message || "Error importing fare mapping"
                );
            }
        }
    };

    // Menu for fare management actions
    const fareMappingMenu = (
        <Menu>
            <Menu.Item key="exportFareMapping">
                <Button
                    onClick={handleExportFareMapping}
                    disabled={
                        isLoading ||
                        isInitializeLoading ||
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    loading={isBackupProcessRunning}
                    className="w-full"
                >
                    Export Fare Mapping
                </Button>
            </Menu.Item>
            <Menu.Item key="importFareMapping">
                <Button
                    onClick={() => setIsImportModalVisible(true)}
                    disabled={
                        isLoading ||
                        isInitializeLoading ||
                        isProcessRunning ||
                        isGraphProcessRunning ||
                        isBackupProcessRunning ||
                        isRestoreProcessRunning
                    }
                    loading={isRestoreProcessRunning}
                    className="w-full"
                >
                    Import Fare Mapping
                </Button>
            </Menu.Item>
        </Menu>
    );

    const handleToggleFreezeSync = async (checked) => {
        try {
            const response = await axios.get(`/api/summary/sync/freeze/toggle`);
            setFreezeSync(checked);
            toast.success(
                response.data.message || "Sync operation toggled successfully"
            );
        } catch (error) {
            console.error("Error toggling freeze status:", error);
            setFreezeSync(!checked);
            toast.error("Error toggling freeze status");
        }
    };

    useEffect(() => {
        const fetchTransferWaitTime = async () => {
            try {
                const response = await axios.get(
                    `/api/summary/global/transfer-wait-time`
                );
                setTransferWaitTime(response.data.maxTransferWaitTime);
            } catch (error) {
                console.error("Error fetching transfer wait time:", error);
            }
        };

        fetchTransferWaitTime();
    }, []);

    useEffect(() => {
        const fetchHubNodeDistance = async () => {
            try {
                const response = await axios.get(
                    `/api/summary/global/hub-node-distance`
                );
                setHubNodeDistance(response.data.hubNodeDistance);
            } catch (error) {
                console.error("Error fetching transfer wait time:", error);
            }
        };

        fetchHubNodeDistance();
    }, []);

    useEffect(() => {
        const fetchRideOnDemandTriggerDistanceThreshold = async () => {
            try {
                const response = await axios.get(
                    `/api/summary/global/rideOnDemandTriggerDistanceThreshold`
                );
                setRideOnDemandTriggerDistanceThreshold(response.data.rideOnDemandTriggerDistanceThreshold);
            } catch (error) {
                console.error("Error fetching ride on demand trigger distance threshold:", error);
            }
        };

        fetchRideOnDemandTriggerDistanceThreshold();
    }, []);

    useEffect(() => {
        const fetchTimeQualityThreshold = async () => {
            try {
                const response = await axios.get(
                    `/api/summary/global/timeQualityThreshold`
                );
                setTimeQualityThreshold(response.data.timeQualityThreshold);
            } catch (error) {
                console.error("Error fetching time quality threshold:", error);
            }
        };

        fetchTimeQualityThreshold();
    }, []);

    useEffect(() => {
        const fetchMaxLowestCostMatchingResults = async () => {
            try {
                const response = await axios.get(
                    `/api/summary/global/max-lowest-cost-matching-results`
                );
                setMaxLowestCostMatchingResults(response.data.maxLowestCostMatchingResults);
            } catch (error) {
                console.error("Error fetching max lowest-cost matching results:", error);
            }
        };

        fetchMaxLowestCostMatchingResults();
    }, []);

    const handleTransferWaitTime = (e) => {
        const value = e.target.value;
        const numericValue = Number(value);

        // Allow only empty string or values between 1 and 20
        if (value === "" || (numericValue >= 1 && numericValue <= 20)) {
            setTransferWaitTime(value);

            // Clear previous debounce
            if (debounceTimer) clearTimeout(debounceTimer);

            // Debounced PATCH call
            const timer = setTimeout(async () => {
                if (value !== "" && numericValue >= 1 && numericValue <= 20) {
                    try {
                        await axios.patch(`/api/summary/global/transfer-wait-time`, {
                            maxTransferWaitTime: numericValue,
                        });
                        toast.success("Transfer wait time updated successfully");
                    } catch (error) {
                        toast.error("Error updating transfer wait time");
                    }
                }
            }, 1000);

            setDebounceTimer(timer);
        } else {
            toast.warning("Please enter a value between 1 and 20");
        }
    };

    const handleHubNodeDistance = (e) => {
        const value = e.target.value;
        const numericValue = Number(value);

        // Allow only empty string or values between 1 and 20
        if (value === "" || (numericValue >= 1 && numericValue <= 20)) {
            setHubNodeDistance(value);

            // Clear previous debounce
            if (debounceTimer) clearTimeout(debounceTimer);

            // Debounced PATCH call
            const timer = setTimeout(async () => {
                if (value !== "" && numericValue >= 1 && numericValue <= 20) {
                    try {
                        await axios.patch(`/api/summary/global/hub-node-distance`, {
                            hubNodeDistance: numericValue,
                        });
                        toast.success("Hub node distance updated successfully");
                    } catch (error) {
                        toast.error("Error updating hub node distance");
                    }
                }
            }, 1000);

            setDebounceTimer(timer);
        } else {
            toast.warning("Please enter a value between 1 and 20");
        }
    };

    const handleRideOnDemandTriggerDistanceThreshold = (e) => {
        const value = e.target.value;
        const numericValue = Number(value);

        // Allow only empty string or values >= 1
        if (value === "" || numericValue >= 1) {
            setRideOnDemandTriggerDistanceThreshold(value);

            // Clear previous debounce
            if (debounceTimer) clearTimeout(debounceTimer);

            // Debounced PATCH call
            const timer = setTimeout(async () => {
                if (value !== "" && numericValue >= 1) {
                    try {
                        await axios.patch(`/api/summary/global/rideOnDemandTriggerDistanceThreshold`, {
                            rideOnDemandTriggerDistanceThreshold: numericValue,
                        });
                        toast.success("Ride on demand trigger distance threshold updated successfully");
                    } catch (error) {
                        toast.error("Error updating ride on demand trigger distance threshold");
                    }
                }
            }, 1000);

            setDebounceTimer(timer);
        } else {
            toast.warning("Please enter a value greater than or equal to 1");
        }
    };

    const handleTimeQualityThreshold = (e) => {
        const value = e.target.value;
        const numericValue = Number(value);

        if (value === "" || numericValue >= 1) {
            setTimeQualityThreshold(value);

            if (debounceTimer) clearTimeout(debounceTimer);

            const timer = setTimeout(async () => {
                if (value !== "" && numericValue >= 1) {
                    try {
                        await axios.patch(`/api/summary/global/timeQualityThreshold`, {
                            timeQualityThreshold: numericValue,
                        });
                        toast.success("Time quality threshold updated successfully");
                    } catch (error) {
                        toast.error("Error updating time quality threshold");
                    }
                }
            }, 1000);

            setDebounceTimer(timer);
        } else {
            toast.warning("Please enter a value greater than or equal to 1");
        }
    };

    const handleMaxLowestCostMatchingResults = (e) => {
        const value = e.target.value;
        const numericValue = Number(value);

        if (value === "" || (Number.isInteger(numericValue) && numericValue >= 0)) {
            setMaxLowestCostMatchingResults(value);

            if (debounceTimer) clearTimeout(debounceTimer);

            const timer = setTimeout(async () => {
                if (value !== "" && Number.isInteger(numericValue) && numericValue >= 0) {
                    try {
                        await axios.patch(`/api/summary/global/max-lowest-cost-matching-results`, {
                            maxLowestCostMatchingResults: numericValue,
                        });
                        toast.success("Max lowest-cost matching results updated successfully");
                    } catch (error) {
                        toast.error(
                            error.response?.data?.message ||
                            "Error updating max lowest-cost matching results"
                        );
                    }
                }
            }, 1000);

            setDebounceTimer(timer);
        } else {
            toast.warning("Enter a non-negative whole number (0 = no limit)");
        }
    };

    // Fetch and manage invitation message template
    useEffect(() => {
        const fetchInvitationMessage = async () => {
            try {
                const response = await axios.get(`/api/userInvitation/message`);
                setInviteMessageTemplate(response.data.invitationMessage);
            } catch (error) {
                console.error("Error fetching invitation message:", error);
            }
        };
        fetchInvitationMessage();
    }, []);

    const handleSaveInvitationMessage = async () => {
        try {
            const response = await axios.patch(`/api/userInvitation/message`, {
                message: inviteMessageTemplate,
            });
            toast.success(
                response.data.message || "Invitation message saved successfully"
            );
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Error saving invitation message"
            );
        }
    };

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="DataBase Control"/>
                <div className="dashboard-content-container">
                    <div className="flex flex-col gap-4">
                        {/* Row 1 */}
                        <div className="flex flex-row justify-center gap-4 mt-4">
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaDatabase
                                                size={20}
                                                style={{color: "#003cff"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Initialize/Sync 511 Database
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#003cff",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("Initialize511database")} // open modal on click
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Select agencies to initialize or sync
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                            >
                                <div className="flex justify-start h-full">
                                    <Dropdown
                                        overlayClassName="custom-agency-dropdown"
                                        overlay={
                                            <div
                                                style={{
                                                    padding: "12px",
                                                    maxHeight: "300px",
                                                    overflowY: "auto",
                                                    overflowX: "hidden", // 🔥 disables horizontal scrolling
                                                    background: "white",
                                                    boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                                                    borderRadius: "6px",
                                                    width: "100%", // 🔥 auto-expand to full width
                                                }}
                                            >
                                                <div className="mb-3">
                                                    <Button
                                                        disabled={
                                                            isProcessRunning ||
                                                            isGraphProcessRunning ||
                                                            isBackupProcessRunning ||
                                                            isRestoreProcessRunning
                                                        }
                                                        type="primary"
                                                        size="small"
                                                        onClick={() => {
                                                            if (selectedAgencies.length > 0) {
                                                                initializeDataBase();
                                                            } else {
                                                                message.warning(
                                                                    "Please select at least one agency"
                                                                );
                                                            }
                                                        }}
                                                    >
                                                        Initialize/Sync Selected
                                                    </Button>
                                                </div>

                                                <div className="mb-3">
                                                    <Checkbox
                                                        disabled={
                                                            isProcessRunning ||
                                                            isGraphProcessRunning ||
                                                            isBackupProcessRunning ||
                                                            isRestoreProcessRunning
                                                        }
                                                        onChange={(e) =>
                                                            handleSelectAllAgencies(e.target.checked)
                                                        }
                                                        checked={
                                                            selectedAgencies.length === agencies?.length
                                                        }
                                                        indeterminate={
                                                            selectedAgencies.length > 0 &&
                                                            selectedAgencies.length < agencies?.length
                                                        }
                                                    >
                                                        Select All
                                                    </Checkbox>
                                                </div>

                                                {agencies?.map((agency) => (
                                                    <div
                                                        key={agency[0]}
                                                        className="flex items-center h-8 w-full"
                                                    >
                                                        <Checkbox
                                                            disabled={
                                                                isProcessRunning ||
                                                                isGraphProcessRunning ||
                                                                isBackupProcessRunning ||
                                                                isRestoreProcessRunning
                                                            }
                                                            value={agency[0]}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setSelectedAgencies((prev) => [
                                                                        ...prev,
                                                                        agency[0],
                                                                    ]);
                                                                } else {
                                                                    setSelectedAgencies((prev) =>
                                                                        prev.filter((a) => a !== agency[0])
                                                                    );
                                                                }
                                                            }}
                                                            checked={selectedAgencies.includes(agency[0])}
                                                        >
                                                            <strong>{agency[0]}</strong> (
                                                            {agency[1].agencyName})
                                                        </Checkbox>
                                                    </div>
                                                ))}
                                            </div>
                                        }
                                        trigger={["click"]}
                                        placement="bottomLeft"
                                    >
                                        <Button
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                            loading={isInitializeLoading}
                                            className="w-[80%] flex justify-between items-center"
                                        >
                                            <span>Select Agencies to Initialize/Sync</span>
                                            <DownOutlined/>
                                        </Button>
                                    </Dropdown>
                                </div>
                            </Card>

                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaDatabase
                                                size={20}
                                                style={{color: "#003cff"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Initialize Non 511 Database
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#003cff",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("InitializeNon511Database")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Select agencies to initialize or sync
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                            >
                                <div className="flex flex-row items-center space-x-3 h-full">
                                    <Dropdown
                                        overlayClassName="non-gtfs-dropdown"
                                        overlay={
                                            <div
                                                style={{
                                                    padding: "12px",
                                                    maxHeight: "300px",
                                                    overflowY: "auto",
                                                    overflowX: "hidden",
                                                    background: "white",
                                                    boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                                                    borderRadius: "6px",
                                                    width: "100%",
                                                }}
                                            >
                                                {nonGtfsAgencies?.map((agency) => (
                                                    <div
                                                        key={agency[0]}
                                                        className="flex items-center h-8 cursor-pointer hover:bg-gray-100 px-2 rounded"
                                                        onClick={() => {
                                                            if (selectedAgencies.includes(agency[0])) {
                                                                setSelectedAgencies((prev) =>
                                                                    prev.filter((a) => a !== agency[0])
                                                                );
                                                            } else {
                                                                setSelectedAgencies((prev) => [
                                                                    ...prev,
                                                                    agency[0],
                                                                ]);
                                                            }
                                                        }}
                                                    >
                            <span className="text-sm text-black">
                              <strong>{agency[0]}</strong> (
                                {agency[1].agencyName})
                            </span>
                                                    </div>
                                                ))}
                                            </div>
                                        }
                                        trigger={["click"]}
                                        placement="bottomLeft"
                                    >
                                        <Button
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                            loading={isInitializeLoading}
                                            className="w-[80%] flex justify-between items-center"
                                        >
                                            <span>Non GTFS Agencies</span>
                                            <DownOutlined/>
                                        </Button>
                                    </Dropdown>

                                    {/* Manual Upload Button */}
                                    <Button
                                        disabled={
                                            isProcessRunning ||
                                            isGraphProcessRunning ||
                                            isBackupProcessRunning ||
                                            isRestoreProcessRunning
                                        }
                                        type="default"
                                        size="small"
                                        icon={<UploadOutlined/>}
                                        onClick={showManualUploadModal}
                                    >
                                        Upload Manually
                                    </Button>
                                </div>
                            </Card>
                        </div>
                        {/* Row 2 */}
                        <div className="flex flex-row justify-center gap-4 mt-4">
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaProjectDiagram
                                                size={20}
                                                style={{color: "#2563eb"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Graph Database Actions
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#2563eb",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("GraphDatabaseActions")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1 ml-1">
                                            (Re)Synchronize graph with the fresh data of routes for
                                            the current day
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                            >
                                <div className="flex justify-start h-full">
                                    <Button
                                        disabled={
                                            isProcessRunning ||
                                            isGraphProcessRunning ||
                                            isBackupProcessRunning ||
                                            isRestoreProcessRunning
                                        }
                                        onClick={handleGraphSync}
                                    >
                                        <div className="flex flex-row space-x-2">
                                            <GoDatabase size={15} className="mt-1 -ml-2"/>
                                            <span>Sync Graph Database</span>
                                        </div>
                                    </Button>
                                </div>
                            </Card>
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaDatabase
                                                size={20}
                                                style={{color: "#ff0000"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Purge Database Contents
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#ff0000",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("PurgeDatabaseContents")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Permanently delete database contents (excluding protected
                                            tables)
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                            >
                                <div className="flex justify-start h-full">
                                    <div className="flex flex-col gap-2 w-full">
                                        <div className="flex flex-row space-x-2 items-center">
                                            <Popconfirm
                                                title="Are you sure you want to purge the database?"
                                                onConfirm={clearDataBase}
                                                onCancel={cancel}
                                                okText="Yes"
                                                cancelText="No"
                                            >
                                                <Button
                                                    disabled={
                                                        isLoading ||
                                                        isInitializeLoading ||
                                                        isProcessRunning ||
                                                        isGraphProcessRunning ||
                                                        isBackupProcessRunning ||
                                                        isRestoreProcessRunning
                                                    }
                                                    loading={isLoading}
                                                    className="w-[40%] border-red-600 hover:border-red-600 flex items-center justify-center gap-2"
                                                >
                          <span className="text-red-600 hover:text-red-600">
                            Purge Database
                          </span>
                                                </Button>
                                            </Popconfirm>
                                            <Tooltip title="This action cannot be undone.">
                                                <IoMdInformationCircleOutline
                                                    size={20}
                                                    style={{color: "#42A5F5"}}
                                                />
                                            </Tooltip>
                                            <Popconfirm
                                                title="Are you sure you want to purge the Graph database?"
                                                onConfirm={handlePurgeGraphDatabase}
                                                onCancel={cancel}
                                                okText="Yes"
                                                cancelText="No"
                                            >
                                                <Button
                                                    disabled={
                                                        isLoading ||
                                                        isInitializeLoading ||
                                                        isProcessRunning ||
                                                        isGraphProcessRunning ||
                                                        isBackupProcessRunning ||
                                                        isRestoreProcessRunning
                                                    }
                                                    loading={isGraphProcessRunning}
                                                    className="w-[40%] border-red-600 hover:border-red-600 flex items-center justify-center gap-2"
                                                >
                          <span className="text-red-600 hover:text-red-600">
                            Purge Graph Database
                          </span>
                                                </Button>
                                            </Popconfirm>
                                            <Tooltip title="This action cannot be undone.">
                                                <IoMdInformationCircleOutline
                                                    size={20}
                                                    style={{color: "#42A5F5"}}
                                                />
                                            </Tooltip>
                                        </div>
                                    </div>
                                </div>
                            </Card>
                        </div>

                        {/* Row of 3 */}
                        <div className="flex flex-row justify-center gap-4 mt-4">
                            {/* Card 1: Node Management */}

                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <IoSearchOutline
                                                size={20}
                                                style={{color: "#61c084"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Synchronization & Backup Logs
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#61c084",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("Synchronization&BackupLogs")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Search through logs and backup files (including
                                            System/Agency node exports adn Sync logs)
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                            >
                                <div className="flex justify-start h-full">
                                    <div className="flex flex-col gap-2 w-full">
                                        {/* <span className="font-medium whitespace-nowrap">
                      Search Log Files
                    </span> */}
                                        <Select
                                            placeholder="Search log files..."
                                            showSearch
                                            className="w-full"
                                            dropdownRender={(menu) => (
                                                <div style={{maxHeight: "200px", overflowY: "auto"}}>
                                                    {" "}
                                                    {/* ① Scrollbar + ② Limit height */}
                                                    {[...logFilesName].reverse().map((file) => (
                                                        <div
                                                            key={file}
                                                            className="flex justify-between items-center p-2"
                                                        >
                                                            <span className="w-[500px] truncate">{file}</span>
                                                            <Space>
                                                                <Button
                                                                    icon={<DownloadOutlined/>}
                                                                    disabled={
                                                                        isProcessRunning ||
                                                                        isGraphProcessRunning ||
                                                                        isBackupProcessRunning ||
                                                                        isRestoreProcessRunning
                                                                    }
                                                                    onClick={() => handleDownload(file)}
                                                                />
                                                                <Button
                                                                    danger
                                                                    icon={<DeleteOutlined/>}
                                                                    disabled={
                                                                        isProcessRunning ||
                                                                        isGraphProcessRunning ||
                                                                        isBackupProcessRunning ||
                                                                        isRestoreProcessRunning
                                                                    }
                                                                    onClick={() => handleDelete(file)}
                                                                />
                                                            </Space>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            filterOption={(input, option) =>
                                                option?.value
                                                    ?.toLowerCase()
                                                    .includes(input.toLowerCase())
                                            }
                                        />
                                    </div>
                                </div>
                            </Card>
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaCircle
                                                size={20}
                                                style={{color: "#ea580c"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Node Management
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#ea580c",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("NodeManagement")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Backup and restore database nodes.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                                bodyStyle={{padding: 24}}
                            >
                                <div className="flex justify-start items-center h-full w-full gap-10">
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={handleBackupNode}
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                            loading={isBackupProcessRunning}
                                        >
                                            Backup Nodes
                                        </Button>
                                        <Tooltip
                                            title="Backup Agency/System Nodes along with Agency Account Meta Info and
                                             UsersBackup Agency/System Nodes, Users, and Agency Account Metadata.
                                              After purging the database, restore the backed-up data"
                                        >
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={() => setIsRestoreModalVisible(true)}
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                            loading={isRestoreProcessRunning}
                                        >
                                            Restore Nodes
                                        </Button>
                                        <Tooltip
                                            title="First take the backup of Agency/System Nodes, Users and Agency
                                             Account Meta Info and restore only after pup data"
                                        >
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                </div>
                            </Card>
                            {/* Card 2: Fare Management */}
                        </div>

                        {/* Row 4 */}
                        <div className="flex flex-row justify-center gap-4 mt-4">
                            {/* Configuration Card */}

                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <FaMoneyBill
                                                size={20}
                                                style={{color: "#85bb65"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">
                                                Fare Management
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#85bb65",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("FareManagement")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Export and import fare mapping categories.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-[150px] no-border-head bg-gray-100"
                                bodyStyle={{padding: 24}}
                            >
                                <div className="flex justify-start items-center h-full w-full gap-10">
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={handleExportFareMapping}
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        >
                                            Export Fare Mapping Template
                                        </Button>
                                        <Tooltip
                                            title="Download fare mapping template. It wil contain (GTFS Rider Category
                                             Id, GTFS Rider Description, Agency Account Id)"
                                        >
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={() => setIsImportModalVisible(true)}
                                            disabled={
                                                isLoading ||
                                                isInitializeLoading ||
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                            loading={isRestoreProcessRunning}
                                        >
                                            Import Fare Mapping
                                        </Button>
                                        <Tooltip
                                            title="Import fare mapping This file will be created using exported fare
                                             mapping template and must contain following columns (GTFS Rider
                                              Category Id, GTFS Rider Description, Agency Account Id, AZ3 Fare Rider
                                              Category)"
                                        >
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                </div>
                            </Card>
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <IoSettingsOutline
                                                size={20}
                                                style={{color: "#9b43eb"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">Configuration</h2>
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Adjust database operation settings.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-auto no-border-head bg-gray-100"
                                bodyStyle={{padding: 16}}
                            >
                                <div className="flex flex-col divide-y divide-gray-300">
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Transfer Wait Time (minutes)
                      </span>
                                            <Tooltip
                                                title="Maximum wait time in minutes before transfer synchronization">
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Input
                                            type="number"
                                            step="0.1"
                                            className="w-32"
                                            value={transferWaitTime}
                                            onChange={handleTransferWaitTime}
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Hub Node Selection Distance (miles)
                      </span>
                                            <Tooltip
                                                title="Maximum straight line distance of node from origin node to take for it to be considered a hub">
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Input
                                            type="number"
                                            step="0.1"
                                            className="w-32"
                                            value={hubNodeDistance}
                                            onChange={handleHubNodeDistance}
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Ride On Demand Trigger Distance Threshold (miles)
                      </span>
                                            <Tooltip
                                                title="Distance threshold in miles to trigger ride on demand service">
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Input
                                            type="number"
                                            step="0.1"
                                            className="w-32"
                                            value={rideOnDemandTriggerDistanceThreshold}
                                            onChange={handleRideOnDemandTriggerDistanceThreshold}
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Time Quality Threshold
                      </span>
                                            <Tooltip
                                                title="Maximum allowed time quality ratio for trip filtering">
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Input
                                            type="number"
                                            step="0.1"
                                            className="w-32"
                                            value={timeQualityThreshold}
                                            onChange={handleTimeQualityThreshold}
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Max lowest-cost matching results
                      </span>
                                            <Tooltip
                                                title="After other filters, keep at most this many trip options with the lowest route cost (all types combined). Use 0 for no limit."
                                            >
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Input
                                            type="number"
                                            min={0}
                                            step={1}
                                            className="w-32"
                                            value={maxLowestCostMatchingResults}
                                            onChange={handleMaxLowestCostMatchingResults}
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <div className="flex items-center gap-2">
                      <span className="text-lg font-bold whitespace-nowrap">
                        Freeze Sync Operations
                      </span>
                                            <Tooltip title="Temporarily pause all synchronization processes">
                                                <IoMdInformationCircleOutline size={20}/>
                                            </Tooltip>
                                        </div>
                                        <Switch
                                            checked={freezeSync}
                                            onChange={handleToggleFreezeSync}
                                            size="default"
                                            disabled={
                                                isProcessRunning ||
                                                isGraphProcessRunning ||
                                                isBackupProcessRunning ||
                                                isRestoreProcessRunning
                                            }
                                        />
                                    </div>
                                </div>
                            </Card>

                            {/* Add Agency Card */}
                        </div>

                        {/* Row 5 */}
                        <div className=" h-1 flex flex-row justify-center gap-4 mt-4">
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <IoSettingsOutline
                                                size={20}
                                                style={{color: "#3b82f6"}}
                                                className="mt-2"
                                            />
                                            <h2 className="text-xl font-bold mt-1">Add Agency</h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#3b82f6",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("AddAgency")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Add new agency mappings and configurations.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] no-border-head bg-gray-100"
                                bodyStyle={{padding: 24}}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "8px",
                                    }}
                                >
                                    {/* GTFS Switch */}
                                    <div className="flex items-center gap-2">
                                        <span>Is GTFS:</span>
                                        <Switch
                                            size="small"
                                            checked={agencyData.isGtfs}
                                            onChange={(checked) =>
                                                setAgencyData({...agencyData, isGtfs: checked})
                                            }
                                        />
                                    </div>

                                    {/* Existing Colors */}
                                    <div
                                        style={{
                                            display: "flex",
                                            gap: 4,
                                            flexWrap: "wrap",
                                            maxWidth: "100%",
                                            minHeight: "30px",
                                            alignItems: "center",
                                        }}
                                    >
                                        {Object.entries(existingColorMap).map(
                                            ([agencyName, color]) => (
                                                <Tooltip
                                                    title={`${agencyName} (${color})`}
                                                    key={agencyName}
                                                >
                                                    <div
                                                        style={{
                                                            width:
                                                                agencyData.color === color ||
                                                                similarColors.includes(color)
                                                                    ? 20
                                                                    : 16,
                                                            height:
                                                                agencyData.color === color ||
                                                                similarColors.includes(color)
                                                                    ? 20
                                                                    : 16,
                                                            borderRadius: "50%",
                                                            backgroundColor: color,
                                                            border:
                                                                agencyData.color === color
                                                                    ? "3px solid black"
                                                                    : similarColors.includes(color)
                                                                        ? "2px solid black"
                                                                        : color === "#FFFFFF"
                                                                            ? "1px solid #ddd"
                                                                            : "none",
                                                            cursor: "pointer",
                                                            transition: "all 0.2s ease",
                                                            margin:
                                                                agencyData.color === color ||
                                                                similarColors.includes(color)
                                                                    ? -2
                                                                    : 0,
                                                        }}
                                                    />
                                                </Tooltip>
                                            )
                                        )}
                                    </div>

                                    {/* Agency Name, Identifier, Color */}
                                    <div
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "8px",
                                            flexWrap: "wrap",
                                        }}
                                    >
                                        <Input
                                            placeholder="Agency Name"
                                            className="w-[45%]"
                                            value={agencyData.newAgencyName}
                                            onChange={(e) =>
                                                setAgencyData({
                                                    ...agencyData,
                                                    newAgencyName: e.target.value,
                                                })
                                            }
                                        />
                                        <Input
                                            placeholder="Agency Identifier"
                                            className="w-[45%]"
                                            value={agencyData.newAgencyIdentifier}
                                            onChange={(e) =>
                                                setAgencyData({
                                                    ...agencyData,
                                                    newAgencyIdentifier: e.target.value,
                                                })
                                            }
                                            maxLength={2}
                                        />
                                        <span>Color:</span>
                                        <ColorPicker
                                            format="hex"
                                            size="small"
                                            disabledAlpha
                                            value={agencyData.color}
                                            showText
                                            onChange={handleColorChange}
                                            onOpenChange={(open) => !open && handleColorBlur()}
                                        />
                                        {agencyData.color === "#000000" && (
                                            <span style={{color: "gray", fontSize: "0.8rem"}}>
                        Using default color (black)
                      </span>
                                        )}
                                    </div>

                                    {/* Color Warning */}
                                    {similarColors.length > 0 && (
                                        <div
                                            style={{
                                                padding: "8px 12px",
                                                backgroundColor: "#fff7e6",
                                                border: "1px solid #ffc069",
                                                borderRadius: "4px",
                                                color: "#d46b08",
                                                fontSize: "0.85rem",
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "8px",
                                            }}
                                        >
                                            <span style={{fontSize: "1.2rem"}}>⚠️</span>
                                            <span>
                        This color is too similar to existing agency colors.
                        Please pick another.
                      </span>
                                        </div>
                                    )}

                                    {/* Node Mapping Rows - scrollable if > 2 rows */}
                                    <div
                                        style={{
                                            maxHeight: "calc(1 * 65px + 8px)", // show only 1 row
                                            overflowY:
                                                agencyData.nodeMapping.length > 1 ? "auto" : "visible",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: "8px",
                                        }}
                                    >
                                        {agencyData.nodeMapping.map((node, index) => (
                                            <div
                                                key={index}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "8px",
                                                }}
                                            >
                                                <Select
                                                    style={{width: "30%"}}
                                                    placeholder="Type"
                                                    value={node.type}
                                                    onChange={(value) => handleTypeChange(value, index)}
                                                    options={getTypeOptions(index)}
                                                />
                                                <Select
                                                    style={{width: "30%"}}
                                                    placeholder="Has Station"
                                                    value={node.hasStation}
                                                    onChange={(value) =>
                                                        handleHasStationChange(value, index)
                                                    }
                                                    options={getHasStationOptions(node.type, index)}
                                                    disabled={["1", "2", "3"].includes(node.type)}
                                                />
                                                <Select
                                                    style={{width: "30%"}}
                                                    placeholder="Node Type"
                                                    value={node.nodeType}
                                                    onChange={(value) => {
                                                        const newNodeMapping = [...agencyData.nodeMapping];
                                                        newNodeMapping[index] = {
                                                            ...node,
                                                            nodeType: value,
                                                        };
                                                        setAgencyData({
                                                            ...agencyData,
                                                            nodeMapping: newNodeMapping,
                                                        });
                                                    }}
                                                    options={getNodeTypeOptions(
                                                        node.type,
                                                        node.hasStation
                                                    )}
                                                    disabled={["1", "2", "3"].includes(node.type)}
                                                />
                                                {agencyData.nodeMapping.length > 1 && (
                                                    <Tooltip title="Remove this mapping row">
                                                        <Button
                                                            type="text"
                                                            danger
                                                            onClick={() => removeRow(index)}
                                                        >
                                                            <MinusCircleOutlined/>
                                                        </Button>
                                                    </Tooltip>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {/* Action Buttons */}
                                    <div
                                        style={{
                                            display: "flex",
                                            gap: "8px",
                                            alignItems: "center",
                                        }}
                                    >
                                        <Tooltip
                                            title={
                                                !isRowComplete(
                                                    agencyData.nodeMapping[
                                                    agencyData.nodeMapping.length - 1
                                                        ]
                                                )
                                                    ? "Please fill all fields in the current row"
                                                    : ""
                                            }
                                        >
                                            <Button
                                                type="dashed"
                                                onClick={addRow}
                                                icon={<PlusOutlined/>}
                                                disabled={!canAddNewRow()}
                                            >
                                                Add Row
                                            </Button>
                                        </Tooltip>

                                        <Tooltip
                                            title={
                                                !isRowComplete(
                                                    agencyData.nodeMapping[
                                                    agencyData.nodeMapping.length - 1
                                                        ]
                                                )
                                                    ? "Please fill all fields in the current row"
                                                    : ""
                                            }
                                        >
                                            <Button
                                                type="primary"
                                                onClick={handleAddAgency}
                                                disabled={
                                                    !agencyData.newAgencyName ||
                                                    !agencyData.nodeMapping.every(
                                                        (node) =>
                                                            node.type !== null &&
                                                            node.hasStation !== null &&
                                                            node.nodeType !== ""
                                                    ) ||
                                                    agencyData.color === "#000000" ||
                                                    isColorTooSimilar(agencyData.color)
                                                }
                                            >
                                                Add
                                            </Button>
                                        </Tooltip>
                                    </div>
                                </div>
                            </Card>

                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <UserAddOutlined size={20} className="mt-2"/>
                                            <h2 className="text-xl font-bold mt-1">
                                                Invitation Management
                                            </h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#000000",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("InvitationManagement")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Send invitations to new users individually or via CSV
                                            batch.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] no-border-head bg-gray-100"
                                bodyStyle={{padding: 24}}
                            >
                                <div className="flex justify-start items-center gap-10">
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={showInviteModalLocal}
                                            disabled={isLoading || isProcessRunning}
                                        >
                                            Invite Person
                                        </Button>
                                        <Tooltip title="Invite a single user by mobile/email.">
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={showBatchInviteModalLocal}
                                            disabled={isLoading || isProcessRunning}
                                        >
                                            Batch Invite Users
                                        </Button>
                                        <Tooltip title="Upload a CSV file to invite users in bulk.">
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                </div>
                                <div className="mt-4">
                                    <TextArea
                                        value={inviteMessageTemplate}
                                        onChange={(e) => setInviteMessageTemplate(e.target.value)}
                                        rows={4}
                                        placeholder="Invitation message template"
                                    />
                                    <Button
                                        type="primary"
                                        onClick={handleSaveInvitationMessage}
                                        className="mt-2"
                                    >
                                        Save Message
                                    </Button>
                                </div>
                            </Card>

                            {/* Node Template Card */}
                            <Card
                                title={
                                    <div>
                                        <div className="flex flex-row space-x-2 mt-2">
                                            <PlusOutlined size={20} className="mt-2"/>
                                            <h2 className="text-xl font-bold mt-1">Node Template</h2>
                                            <FaRegFileAlt
                                                size={20}
                                                style={{
                                                    color: "#000000",
                                                    marginLeft: "8px",
                                                    cursor: "pointer",
                                                    paddingTop: "2px",
                                                }}
                                                onClick={() => setActiveManualType("NodeTemplate")}
                                            />
                                        </div>
                                        <p className="text-gray-500 text-sm mt-1">
                                            Manage node templates individually or batch import via
                                            CSV.
                                        </p>
                                    </div>
                                }
                                variant="borderless"
                                className="w-[40%] h-auto no-border-head bg-gray-100"
                                bodyStyle={{padding: 24}}
                            >
                                <div className="flex justify-start items-center gap-10">
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={showAddNodeTemplateModal}
                                            disabled={isLoading || isProcessRunning}
                                        >
                                            Add Node Template
                                        </Button>
                                        <Tooltip title="Add a single node template.">
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            onClick={showBatchImportModal}
                                            disabled={isLoading || isProcessRunning}
                                        >
                                            Batch Import Templates
                                        </Button>
                                        <Tooltip title="Upload a CSV file to import templates in bulk.">
                                            <IoMdInformationCircleOutline size={20}/>
                                        </Tooltip>
                                    </div>
                                </div>
                            </Card>
                        </div>
                        {/* Invitation Modals */}

                        <Modal
                            title="Invite Person"
                            visible={isInviteModalVisibleLocal}
                            onOk={handleInviteUserLocal}
                            onCancel={handleInviteCancelLocal}
                            okText="Send Invite"
                        >
                            <Input
                                placeholder="Mobile Number"
                                value={inviteMobile}
                                onChange={(e) => setInviteMobile(e.target.value)}
                                style={{width: "100%", marginBottom: 16}}
                            />
                            <Input
                                placeholder="Email (optional)"
                                value={inviteEmail}
                                onChange={(e) => setInviteEmail(e.target.value)}
                                style={{width: "100%"}}
                            />
                        </Modal>
                        <Modal
                            title="Batch Invite Users"
                            visible={isBatchInviteModalVisibleLocal}
                            onOk={handleBatchInviteUsersLocal}
                            onCancel={handleBatchInviteCancelLocal}
                            okText="Upload"
                        >
                            <Upload {...inviteUploadProps}>
                                <Button icon={<UploadOutlined/>}>Select CSV File</Button>
                            </Upload>
                        </Modal>

                        {/* Restore Nodes Modal */}
                        <Modal
                            title="Restore Nodes"
                            open={isRestoreModalVisible}
                            onOk={handleRestoreNodes}
                            onCancel={() => setIsRestoreModalVisible(false)}
                            okText="Restore"
                            confirmLoading={isRestoreLoading}
                        >
                            <Upload {...restoreUploadProps}>
                                <Button icon={<UploadOutlined/>}>Select JSON File</Button>
                            </Upload>
                        </Modal>

                        {/* Import Fare Mapping*/}
                        <Modal
                            title="Import Fare Mapping"
                            open={isImportModalVisible}
                            onOk={handleImportFareMapping}
                            onCancel={() => setIsImportModalVisible(false)}
                            okText="Upload"
                            cancelText="Cancel"
                        >
                            <Upload {...uploadProps}>
                                {/*<span className="font-semibold mb-2">*/}
                                {/*  The CSV file should contain the following columns{" "}*/}
                                {/*</span>*/}
                                {/*                <br/>*/}

                                {/*                <span className="font-normal mt-1">*/}
                                {/*  {" "}*/}
                                {/*                    GTFS Rider Category Id, GTFS Rider Description, Agency Account Id, AZ3 Fare Rider Category*/}
                                {/*</span>*/}

                                <Button className="mt-2" icon={<UploadOutlined/>}>
                                    Select CSV File
                                </Button>
                            </Upload>
                        </Modal>
                        {/* Add Node Template modals below */}
                        <Modal
                            title="Add Node Template"
                            visible={isAddNodeTemplateModalVisible}
                            onOk={handleAddNodeTemplate}
                            onCancel={handleAddNodeTemplateCancel}
                            okText="Add"
                        >
                            <Input
                                placeholder="Description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                style={{width: "100%", marginBottom: 16}}
                            />
                            <Input
                                placeholder="Rider Transit Time"
                                value={riderTransitTime}
                                onChange={(e) => setRiderTransitTime(e.target.value)}
                                type="number"
                                style={{width: "100%", marginBottom: 16}}
                            />
                            <Input
                                placeholder="Driver Transit Time"
                                value={driverTransitTime}
                                onChange={(e) => setDriverTransitTime(e.target.value)}
                                type="number"
                                style={{width: "100%", marginBottom: 16}}
                            />
                            <Input
                                placeholder="Priority"
                                value={priority}
                                onChange={(e) => setPriority(e.target.value)}
                                type="number"
                                style={{width: "100%"}}
                            />
                        </Modal>
                        <Modal
                            title="Batch Import Templates"
                            visible={isBatchImportModalVisible}
                            onOk={handleBatchImport}
                            onCancel={handleBatchImportCancel}
                            okText="Import"
                        >
                            <Upload {...importUploadProps}>
                                <Button icon={<UploadOutlined/>}>Select CSV File</Button>
                            </Upload>
                        </Modal>

                        {/* Manual GTFS Upload Modal */}
                        <Modal
                            title="Upload GTFS ZIP File Manually"
                            open={isManualUploadModalVisible}
                            onOk={handleManualUpload}
                            onCancel={handleManualUploadCancel}
                            okText="Upload"
                            confirmLoading={isManualUploadLoading}
                        >
                            <div className="mb-4">
                                <p className="text-gray-600 mb-2">
                                    Upload a GTFS ZIP file to sync transit data manually. The ZIP
                                    file should contain standard GTFS files (agency.txt,
                                    routes.txt, stops.txt, etc.).
                                </p>
                                <p className="text-gray-500 text-sm">
                                    The agency_id will be automatically extracted from the
                                    agency.txt file in the ZIP.
                                </p>
                            </div>
                            <Upload {...manualUploadProps}>
                                <Button icon={<UploadOutlined/>}>Select ZIP File</Button>
                            </Upload>
                        </Modal>

                        {/* Manual DB Control Modal */}
                        <Modal
                            title={`Manual Database Control: ${activeManualType || ''}`}
                            open={!!activeManualType}
                            onCancel={() => setActiveManualType(null)}
                            footer={[

                                <Button
                                    key="update"
                                    type="primary"
                                    onClick={handleUpdateManualContent}
                                    disabled={manualContent === originalManualContent || isManualContentLoading}
                                    loading={isManualContentUpdating}
                                >
                                    Update
                                </Button>,
                            ]}
                            width={800}
                        >
                            {isManualContentLoading ? (
                                <div className="flex justify-center p-4">Loading...</div>
                            ) : (
                                <TextArea
                                    rows={15}
                                    value={manualContent}
                                    onChange={(e) => setManualContent(e.target.value)}
                                    style={{fontFamily: 'monospace'}}
                                />
                            )}
                        </Modal>
                    </div>
                </div>
            </div>
            {/* AddAgencyModal is now embedded in the Configuration Card */}
        </>
    );
}

export default DatabaseControl;
