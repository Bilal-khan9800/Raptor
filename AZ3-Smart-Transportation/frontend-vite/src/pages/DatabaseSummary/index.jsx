import React, {useEffect, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import {FcFullTrash} from "react-icons/fc";
import axios from "../../utils/axios";
import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "./styles.css";
import {Button, Popconfirm, Table} from "antd";
import io from "socket.io-client"; // needed for process status socket

function DatabaseSummary() {
    // cleaned commented-out legacy state

    // State used for summary table data
    const [originalData, setOriginalData] = useState([]);
    const [paginatedData, setPaginatedData] = useState([]);
    // Process flags driven by socket events
    const [isProcessRunning, setIsProcessRunning] = useState(false);
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false);
    const [isBackupProcessRunning, setIsBackupProcessRunning] = useState(false);
    const [isRestoreProcessRunning, setIsRestoreProcessRunning] = useState(false);

    // cleaned commented-out legacy utilities

    // Socket listener for process status
    useEffect(() => {
        let socket;
        const initialize = async () => {
            socket = io(import.meta.env.VITE_PUBLIC_URL_WEB_SOCKET || 'http://localhost:4000', {withCredentials: true});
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
                        // fetchLogFilesName(); // Removed as per new_code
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
                        // fetchLogFilesName(); // Removed as per new_code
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
                        // fetchLogFilesName(); // Removed as per new_code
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
                        // fetchLogFilesName(); // Removed as per new_code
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
        initialize();
        return () => {
            if (socket) socket.disconnect();
        };
    }, []);

    // Fetch summary data
    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/summary/database/statistics`
            );
            setOriginalData(response.data.dbTableStatistics);
            setPaginatedData(response.data.dbTableStatistics);
        } catch (error) {
            toast.error("Error fetching table stats");
        }
    };

    // Fetch data on mount
    useEffect(() => {
        fetchData();
    }, []);

    // Delete table entries
    const handleDeleteTable = async (tableName) => {
        try {
            const response = await axios.delete(
                `/api/summary/database/${tableName}`
            );
            if (response.status === 200) {
                toast.success("Table Entries Purged successfully!");
                fetchData();
            }
        } catch (error) {
            toast.error("Error Purging Table Entries");
        }
    };

    // Cancel purge action
    const cancel = () => {
        toast.warn("Purge Canceled");
    };

    // Table column definitions
    const columns = [
        {title: "Name", dataIndex: "name", key: "name"},
        {title: "Number of Rows", dataIndex: "count", key: "count"},
        {title: "Storage Consumption", dataIndex: "usage", key: "usage", render: text => `${text} Bytes`},
        {
            title: "Purge", dataIndex: "name", key: "purge", render: text => {
                const restricted = ["users", "sessions", "roles"].includes(text);
                return (
                    <Popconfirm title="Purge?" onConfirm={() => handleDeleteTable(text)} onCancel={cancel}
                                okText="Yes" cancelText="No" disabled={restricted || anyProcessRunning}
                    >
                        <Button danger disabled={restricted || anyProcessRunning}><FcFullTrash/></Button>
                    </Popconfirm>
                );
            }
        }
    ];

    // Combine process flags to disable purge when any process is running
    const anyProcessRunning = isProcessRunning || isGraphProcessRunning || isBackupProcessRunning || isRestoreProcessRunning;

    return (
        <div className="dashboard-content">
            <DashboardHeader btnText="Refresh" pageTitle="Database Summary"/>
            <div className="dashboard-content-container">
                <Table className="p-5" columns={columns} dataSource={paginatedData} pagination={false} rowKey="name"/>
            </div>
        </div>
    );
}

export default DatabaseSummary;
