import {Badge, Button, Card, Divider, Dropdown, Menu, Modal, Pagination, Select, Space, Spin, Table,} from "antd";
import DashboardHeader from "../../components/DashboardHeader";
import "./styles.css";
import React, {useEffect, useMemo, useRef, useState} from "react";
import {toast} from "react-toastify";
import NewRequestForm from "../../components/NewRreqeuestsForm";
import {useLocation} from "react-router-dom";
import axios from "../../utils/axios";
import TripOptionsListMap from "../../components/RouteOptionsListMap";
import TripOptionModal from "../../components/RouteOptionModal";
import flexibleTripCarImage from "../../assets/images/car.png";
import walkingIcon from "../../assets/icons/walking.png";
import originMarkerIcon from "../../assets/icons/green-marker.png";
import destinationMarkerIcon from "../../assets/icons/red-marker.png";
import uberLogo from "../../assets/icons/uber.png";
import lyftLogo from "../../assets/icons/lyft.png";
import waymoLogo from "../../assets/icons/waymo.png";
import {
    CopyOutlined,
    DeleteOutlined,
    DownloadOutlined,
    FileExcelOutlined,
    FileTextOutlined,
    UpCircleOutlined,
} from "@ant-design/icons";

const {Option} = Select;
const REQUEST_LOG_TOAST_ID = "new-request-log-banner";
const REQUEST_STATUS_TOAST_ID = "new-request-status-banner";

const providerLogoMap = {
    uber: uberLogo,
    lyft: lyftLogo,
    waymo: waymoLogo,
};

const formatMinutesToHHMMSS = (minutes) => {
    const numericMinutes = Number(minutes);
    if (!Number.isFinite(numericMinutes) || numericMinutes <= 0) {
        return "00:00:00";
    }

    const totalSeconds = Math.round(numericMinutes * 60);
    const hh = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
    const mm = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
    const ss = String(totalSeconds % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
};

const formatIsoTimeToHHMMSS = (time) => {
    if (!time) return "";
    const str = String(time);
    if (str.includes("T")) {
        const isoTime = str.split("T")[1]?.replace("Z", "") ?? "";
        return isoTime.length >= 8 ? isoTime.slice(0, 8) : isoTime;
    }
    const parts = str.split(":");
    if (parts.length >= 3) return `${parts[0]}:${parts[1]}:${parts[2]}`;
    if (parts.length === 2) return `${parts[0]}:${parts[1]}:00`;
    return str;
};

const NewRequests = () => {
    /* -------------------------- STATE -------------------------- */

    const [baseData, setBaseData] = useState([]);
    const [loading, setLoading] = useState(false);
    const [scheduling, setScheduling] = useState(false);

    const [isMapModalVisible, setIsMapModalVisible] = useState(false);
    // Holds the full matchingTrip object for the map modal so we can access
    // trip-specific rider origin/destination nodes.
    const [tripOption, setTripOption] = useState(null);

    const [isOptionsMapModalVisible, setIsOptionsMapModalVisible] =
        useState(false);
    const [selectedTrip, setSelectedTrip] = useState(null);
    const [requestData, setRequestData] = useState(null);

    const [agencyLogos, setAgencyLogos] = useState({});
    const [logFilesName, setLogFilesName] = useState([]);
    const [csvFilesName, setCsvFilesName] = useState([]);
    const [filteringFilesName, setFilteringFilesName] = useState([]);
    const [searchTerm, setSearchTerm] = useState("");

    const [patrons, setPatrons] = useState([]);
    const [patronsLoading, setPatronsLoading] = useState(false);

    // Scroll to top button
    const [showScrollTopButton, setShowScrollTopButton] = useState(false);
    const scrollContainerRef = useRef(null);

    const showRequestToast = (toastId, type, content, options = {}) => {
        const toastOptions = {
            toastId,
            autoClose: options.autoClose ?? 5000,
            closeOnClick: options.closeOnClick ?? true,
            ...options,
        };

        if (toast.isActive(toastId)) {
            toast.update(toastId, {
                render: content,
                type,
                ...toastOptions,
            });
            return;
        }

        toast[type](content, toastOptions);
    };

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const PAGE_SIZE = 10;

    // Preview modal
    const [previewModal, setPreviewModal] = useState({
        visible: false,
        payload: null,
        tripOption: null,
    });
    const [isFilterSummaryModalVisible, setIsFilterSummaryModalVisible] =
        useState(false);

    const filterSummaryTableData = useMemo(() => {
        const summary = baseData?.filterStageSummary || {};
        const totalFound = Number.isFinite(Number(summary?.total))
            ? Number(summary.total)
            : Number(baseData?.totalTripsIdentified || 0);
        const finalLeft = Number.isFinite(Number(summary?.accepted))
            ? Number(summary.accepted)
            : Number(baseData?.matchingTrips?.length || 0);

        const removed = {
            p1: Number.isFinite(Number(summary?.rejectedP1))
                ? Number(summary.rejectedP1)
                : 0,
            p2: Number.isFinite(Number(summary?.rejectedP2))
                ? Number(summary.rejectedP2)
                : 0,
            p3: Number.isFinite(Number(summary?.rejectedP3))
                ? Number(summary.rejectedP3)
                : 0,
            p4: Number.isFinite(Number(summary?.rejectedP4))
                ? Number(summary.rejectedP4)
                : 0,
            p5: Number.isFinite(Number(summary?.rejectedP5))
                ? Number(summary.rejectedP5)
                : 0,
            p6: Number.isFinite(Number(summary?.rejectedP6))
                ? Number(summary.rejectedP6)
                : 0,
            p7: Number.isFinite(Number(summary?.rejectedP7))
                ? Number(summary.rejectedP7)
                : 0,
            p8: Number.isFinite(Number(summary?.rejectedP8))
                ? Number(summary.rejectedP8)
                : 0,
        };

        return [
            {key: "total", filter: "Total Trips Found", tripsRemoved: totalFound},
            {key: "p1", filter: "P1", tripsRemoved: removed.p1},
            {key: "p2", filter: "P2", tripsRemoved: removed.p2},
            {key: "p3", filter: "P3", tripsRemoved: removed.p3},
            {key: "p4", filter: "P4", tripsRemoved: removed.p4},
            {key: "p5", filter: "P5", tripsRemoved: removed.p5},
            {key: "p6", filter: "P6", tripsRemoved: removed.p6},
            {key: "p7", filter: "P7", tripsRemoved: removed.p7},
            {key: "p8", filter: "P8 (lowest-cost cap)", tripsRemoved: removed.p8},
            {key: "final", filter: "Final Trips Left", tripsRemoved: finalLeft},
        ];
    }, [baseData]);

    /* -------------------------- ROUTE -------------------------- */
    const location = useLocation();
    const queryParams = new URLSearchParams(location.search);
    const searchType = queryParams.get("searchType");

    /* -------------------------- EFFECTS -------------------------- */
    useEffect(() => {
        const stored = localStorage.getItem("selectedTrip");
        if (stored && searchType === "tripsSearch") {
            setSelectedTrip(JSON.parse(stored));
            localStorage.removeItem("selectedTrip");
        }
    }, [searchType]);

    useEffect(() => {
        fetchLogFilesName();
        fetchPatrons();
    }, []);

    /* -------------------------- SCROLL LISTENER -------------------------- */
    const handleScroll = (e) => {
        if (e.target.scrollTop > 300) {
            setShowScrollTopButton(true);
        } else {
            setShowScrollTopButton(false);
        }
    };

    const scrollToTop = () => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTo({
                top: 0,
                behavior: "smooth",
            });
        }
    };

    /* -------------------------- LOG FILES -------------------------- */
    const fetchLogFilesName = async () => {
        try {
            const {data} = await axios.get("/api/trip/log");
            setLogFilesName(data.logFiles || []);
            setCsvFilesName(data.csvFiles || []);
            setFilteringFilesName(data.filteringFiles || []);
        } catch {
            toast.error("Error fetching log files");
        }
    };

    const handleDownload = async (fileName, e) => {
        if (e) {
            e.preventDefault();
        }
        try {
            const {data} = await axios.get("/api/trip/log/download", {
                params: {fileName},
                responseType: "blob",
            });
            const url = window.URL.createObjectURL(new Blob([data]));
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            // toast.success("File downloaded successfully");
        } catch {
            // toast.error(`Error downloading ${fileName}`);
        }
    };

    const handleDelete = async (fileName) => {
        try {
            await axios.delete("/api/trip/log", {params: {fileName}});
            setLogFilesName((prev) => prev.filter((f) => f !== fileName));
            // Also remove the paired CSV file from state if it exists
            const baseName = fileName.replace(/\.(log|csv)$/, "");
            setCsvFilesName((prev) => prev.filter((f) => !f.startsWith(baseName)));
            // toast.success(`${fileName} deleted`);
        } catch {
            // toast.error(`Error deleting ${fileName}`);
        }
    };

    /* -------------------------- PATRONS -------------------------- */
    const fetchPatrons = async () => {
        try {
            setPatronsLoading(true);
            const {data} = await axios.get("/api/patron?pageNumber=1");
            setPatrons(data.patronAccounts || []);
        } catch (err) {
            toast.error("Failed to fetch patrons", err);
        } finally {
            setPatronsLoading(false);
        }
    };

    /* -------------------------- MAP MODALS -------------------------- */
    const showOptionsModal = () => setIsOptionsMapModalVisible(true);
    const handleCancel = () => setIsOptionsMapModalVisible(false);

    const handleOptionDisplayOnModal = (matchingTrip) => {
        const baseOption = matchingTrip?.tripOption || {};
        const transitLegs =
            Array.isArray(baseOption.transitLegs) && baseOption.transitLegs.length > 0
                ? baseOption.transitLegs
                : (() => {
                    const collected = [];
                    for (let i = 0; i < 32; i++) {
                        const key =
                            i === 0 ? "primary" : i === 1 ? "secondary" : i === 2 ? "tertiary" : `leg${i}`;
                        const leg = baseOption[key];
                        if (!leg) break;
                        collected.push(leg);
                    }
                    return collected;
                })();

        setTripOption({
            ...baseOption,
            transitLegs,
            transferWalkDurations:
                baseOption.transferWalkDurations ??
                transitLegs.slice(0, -1).map((leg) => leg.transferWalkDuration ?? 0),
            riderOriginNode:
                matchingTrip?.riderOriginAgencyNode ??
                requestData?.riderOriginNode ??
                null,
            riderDestinationNode:
                matchingTrip?.riderDestinationAgencyNode ??
                requestData?.riderDestinationNode ??
                null,
        });
        setIsMapModalVisible(true);
    };

    const cancelMapModal = () => {
        setTripOption(null);
        setIsMapModalVisible(false);
    };

    /* -------------------------- SEARCH -------------------------- */
    const handleFindDriverTrips = async ({
                                             queryParams,
                                             riderOriginAddress,
                                             riderDestinationAddress,
                                         }) => {
        toast.dismiss(REQUEST_LOG_TOAST_ID);
        toast.dismiss(REQUEST_STATUS_TOAST_ID);
        setLoading(true);
        setBaseData([]);
        setRequestData(null);
        setCurrentPage(1);

        try {
            const {data, status} = await axios.get("/api/trip/match/strategy", {
                params: {
                    ...queryParams,
                    ...(selectedTrip && {rtripId: selectedTrip.rtripId}),
                },
            });

            if (status === 200) {
                // Display file download links if returned by API
                if (data?.fileName) {
                    showRequestToast(
                        REQUEST_LOG_TOAST_ID,
                        "info",
                        <div>
                            <div style={{marginBottom: 4}}>
                                <FileTextOutlined style={{marginRight: 4}}/>
                                <a
                                    href="#"
                                    onClick={(e) => handleDownload(data.fileName + ".log", e)}
                                    style={{
                                        color: "#1890ff",
                                        textDecoration: "underline",
                                        cursor: "pointer",
                                    }}
                                >
                                    {data.fileName}.log
                                </a>
                            </div>
                            {data?.csvFileName && (
                                <div>
                                    <FileExcelOutlined
                                        style={{marginRight: 4, color: "#52c41a"}}
                                    />
                                    <a
                                        href="#"
                                        onClick={(e) =>
                                            handleDownload(data.csvFileName + ".csv", e)
                                        }
                                        style={{
                                            color: "#52c41a",
                                            textDecoration: "underline",
                                            cursor: "pointer",
                                        }}
                                    >
                                        {data.csvFileName}.csv
                                    </a>
                                </div>
                            )}
                        </div>,
                        {
                            autoClose: false,
                            closeOnClick: false,
                        },
                    );
                }

                if (data?.matchingTrips?.length) {
                    // Sort: direct first, then 1-transfer, then 2-transfer;
                    // within each category sort by total duration ascending.
                    const getTripCategory = (t) => {
                        if (t.primary && !t.secondary && !t.tertiary) return 0;
                        if (t.primary && t.secondary && !t.tertiary) return 1;
                        return 2;
                    };
                    data.matchingTrips.sort((a, b) => {
                        const catDiff = getTripCategory(a) - getTripCategory(b);
                        if (catDiff !== 0) return catDiff;
                        return (
                            (a.tripCumulativeDuration || 0) - (b.tripCumulativeDuration || 0)
                        );
                    });
                    setBaseData(data);
                    setAgencyLogos(data.agencyLogo || {});
                    setRequestData({
                        queryParams,
                        riderOriginAddress,
                        riderDestinationAddress,
                        riderOriginNode: data.riderOriginNode ?? null,
                        riderDestinationNode: data.riderDestinationNode ?? null,
                        originNearestStation: data.originNearestStation ?? data.originPrimaryNode ?? null,
                        destinationNearestStation: data.destinationNearestStation ?? data.destinationPrimaryNode ?? null,
                    });
                } else {
                    showRequestToast(REQUEST_STATUS_TOAST_ID, "error", "No Trips Found");
                }
            }
        } catch (err) {
            showRequestToast(
                REQUEST_STATUS_TOAST_ID,
                "error",
                "Failed to fetch trips",
            );
        } finally {
            setLoading(false);
        }
    };

    /* -------------------------- SCHEDULE -------------------------- */
    const handleScheduleTrip = (tripOptionValue, matchingTrip) => {
        const resolvedTripOption =
            tripOptionValue || matchingTrip?.tripOption || null;

        const getQueryParamValue = (key) => {
            if (requestData?.queryParams instanceof URLSearchParams) {
                return requestData.queryParams.get(key);
            }
            return requestData?.queryParams?.[key] ?? null;
        };

        const toNullableNodeId = (value) => {
            if (value === null || value === undefined || value === "") return null;
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : null;
        };

        const selectedOriginNodeId = toNullableNodeId(
            getQueryParamValue("originNodeId"),
        );
        const selectedDestinationNodeId = toNullableNodeId(
            getQueryParamValue("destinationNodeId"),
        );

        const requestSearchBasis =
            requestData?.queryParams instanceof URLSearchParams
                ? requestData.queryParams.get("searchBasis")
                : (requestData?.queryParams?.searchBasis ?? null);

        if (!resolvedTripOption?.primary) {
            toast.error("Trip details are incomplete. Please refresh and try again.");
            return;
        }

        const getFullLeg = (legKey) => {
            if (!legKey) return null;
            return matchingTrip[legKey] || null;
        };

        const buildLegSummary = (legKey) => {
            const leg = getFullLeg(legKey);
            if (!leg) return null;
            const firstNode = leg.tripNodes?.[0];
            const lastNode = leg.tripNodes?.[leg.tripNodes.length - 1];

            return {
                ...(resolvedTripOption?.[legKey] || {}),
                originDepartureTime: firstNode?.departureTime || null,
                destinationArrivalTime: lastNode?.arrivalTime || null,
                // Extract fare from the leg object (matchingTrip[legKey]) which has the calculated fare
                calculatedFare:
                    leg?.calculatedFare ??
                    leg?.fare ??
                    resolvedTripOption?.[legKey]?.calculatedFare ??
                    resolvedTripOption?.[legKey]?.fare ??
                    null,
                fare:
                    leg?.calculatedFare ??
                    leg?.fare ??
                    resolvedTripOption?.[legKey]?.fare ??
                    resolvedTripOption?.[legKey]?.calculatedFare ??
                    null,
            };
        };
        const payload = {
            tripOption: {
                primary: buildLegSummary("primary"),
                secondary: buildLegSummary("secondary"),
                tertiary: buildLegSummary("tertiary"),
                riderOriginNode:
                    matchingTrip?.riderOriginAgencyNode ??
                    resolvedTripOption?.riderOriginNode ??
                    null,
                riderDestinationNode:
                    matchingTrip?.riderDestinationAgencyNode ??
                    resolvedTripOption?.riderDestinationNode ??
                    null,
                searchBasis:
                    requestSearchBasis ??
                    matchingTrip?.tripOption?.searchBasis ??
                    resolvedTripOption?.searchBasis ??
                    null,
                tripStartNodeConfirmedDepartureDateTime:
                    matchingTrip?.tripOption?.tripStartNodeConfirmedDepartureDateTime ??
                    resolvedTripOption?.tripStartNodeConfirmedDepartureDateTime ??
                    null,
                tripStartNodeConfirmedDate:
                    matchingTrip?.tripOption?.tripStartNodeConfirmedDate ??
                    resolvedTripOption?.tripStartNodeConfirmedDate ??
                    null,
                tripEndNodeConfirmedDateTime:
                    matchingTrip?.tripOption?.tripEndNodeConfirmedDateTime ??
                    resolvedTripOption?.tripEndNodeConfirmedDateTime ??
                    null,
                // Ride-on-demand provider names (from backend search response - already randomized)
                startRideName:
                    resolvedTripOption?.startRideServiceName ??
                    matchingTrip?.tripOption?.startRideServiceName ??
                    null,
                endRideName:
                    resolvedTripOption?.endRideServiceName ??
                    matchingTrip?.tripOption?.endRideServiceName ??
                    null,
                // Walk duration data (in minutes, default to 0 if not available)
                riderToTripOriginDuration:
                    resolvedTripOption?.riderToTripOriginDuration ?? 0,
                riderToTripDestinationDuration:
                    resolvedTripOption?.riderToTripDestinationDuration ?? 0,
                firstTransferWalkDuration:
                    resolvedTripOption?.firstTransferWalkDuration ?? 0,
                secondTransferWalkDuration:
                    resolvedTripOption?.secondTransferWalkDuration ?? 0,
                // Walk distance data (in km, default to 0 if not available)
                riderToTripOriginDistance:
                    resolvedTripOption?.riderToTripOriginDistance ?? 0,
                riderToTripDestinationDistance:
                    resolvedTripOption?.riderToTripDestinationDistance ?? 0,
                firstTransferWalkDistance:
                    resolvedTripOption?.firstTransferWalkDistance ?? 0,
                secondTransferWalkDistance:
                    resolvedTripOption?.secondTransferWalkDistance ?? 0,
                // Original departure and arrival times from search results (HH:mm:ss format only)
                originalDepartureTime: formatIsoTimeToHHMMSS(
                    resolvedTripOption?.originalDepartureTime ??
                    matchingTrip?.originalDepartureTime ??
                    null
                ) || null,
                originalArrivalTime: formatIsoTimeToHHMMSS(
                    resolvedTripOption?.originalArrivalTime ??
                    matchingTrip?.originalArrivalTime ??
                    null
                ) || null,
            },
            // confirmedDepartureDate: matchingTrip?.confirmedDepartureDate ?? null,
            riderOriginAddress: requestData?.riderOriginAddress ?? null,
            riderDestinationAddress: requestData?.riderDestinationAddress ?? null,
            riderOriginNode:
                matchingTrip?.riderOriginAgencyNode ??
                resolvedTripOption?.riderOriginNode ??
                null,
            riderDestinationNode:
                matchingTrip?.riderDestinationAgencyNode ??
                resolvedTripOption?.riderDestinationNode ??
                null,
            searchBasis:
                requestSearchBasis ??
                matchingTrip?.tripOption?.searchBasis ??
                resolvedTripOption?.searchBasis ??
                null,
            // Store original times at top level as well for backward compatibility (HH:mm:ss format only)
            originalDepartureTime: formatIsoTimeToHHMMSS(
                resolvedTripOption?.originalDepartureTime ??
                matchingTrip?.originalDepartureTime ??
                null
            ) || null,
            originalArrivalTime: formatIsoTimeToHHMMSS(
                resolvedTripOption?.originalArrivalTime ??
                matchingTrip?.originalArrivalTime ??
                null
            ) || null,
        };

        setPreviewModal({
            visible: true,
            payload,
            tripOption: resolvedTripOption,
        });
    };

    const confirmScheduleTrip = async () => {
        if (!previewModal.payload?.patronId) {
            toast.error("Please select a patron before scheduling the trip");
            return;
        }

        setScheduling(true);
        try {
            const {status, data} = await axios.post(
                "/api/trip/schedule",
                previewModal.payload,
            );

            if (status === 200) {
                toast.success(data?.message || "Trip scheduled successfully!");
                setPreviewModal({visible: false, payload: null, tripOption: null});
            }
        } catch (err) {
            // <-- remove ": any"
            const msg = err.response?.data?.message || "Failed to schedule trip";
            toast.error(msg);
        } finally {
            setScheduling(false);
        }
    };

    /* -------------------------- LOG MENU -------------------------- */
    const sortedLogFiles = [...logFilesName];
    const filteredLogFiles = sortedLogFiles.filter((f) =>
        f.toLowerCase().includes(searchTerm.toLowerCase()),
    );
    const sortedCsvFiles = [...csvFilesName];
    const filteredCsvFiles = sortedCsvFiles.filter((f) =>
        f.toLowerCase().includes(searchTerm.toLowerCase()),
    );
    const sortedFilteringFiles = [...filteringFilesName];
    const filteredFilteringFiles = sortedFilteringFiles.filter((f) =>
        f.toLowerCase().includes(searchTerm.toLowerCase()),
    );

    const renderFileList = (files, emptyMsg) => {
        if (files.length === 0) {
            return (
                <div
                    style={{
                        textAlign: "center",
                        padding: "6px",
                        color: "#888",
                        fontSize: "12px",
                    }}
                >
                    {emptyMsg}
                </div>
            );
        }
        return files.map((file) => (
            <div
                key={file}
                style={{
                    padding: "6px 8px",
                    borderBottom: "1px solid #f0f0f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                }}
            >
        <span
            title={file}
            style={{
                maxWidth: "170px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: "12px",
            }}
        >
          {file}
        </span>
                <Space>
                    <Button
                        size="small"
                        icon={<DownloadOutlined/>}
                        onClick={() => handleDownload(file)}
                    />
                    <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined/>}
                        onClick={() => handleDelete(file)}
                    />
                </Space>
            </div>
        ));
    };

    const menu = (
        <Menu>
            <div
                style={{
                    maxHeight: "350px",
                    overflowY: "auto",
                    width: "320px",
                    padding: "8px",
                }}
            >
                {/* Log Files Section */}
                <div
                    style={{
                        fontWeight: "bold",
                        padding: "4px 8px",
                        color: "#1890ff",
                        borderBottom: "2px solid #1890ff",
                        marginBottom: 4,
                    }}
                >
                    <FileTextOutlined style={{marginRight: 4}}/> Log Files
                </div>
                {renderFileList(filteredLogFiles, "No matching log files")}

                {/* CSV Files Section */}
                <div
                    style={{
                        fontWeight: "bold",
                        padding: "4px 8px",
                        color: "#fa8c16",
                        borderBottom: "2px solid #fa8c16",
                        marginTop: 8,
                        marginBottom: 4,
                    }}
                >
                    <FileExcelOutlined style={{marginRight: 4}}/> Filtering
                </div>
                {renderFileList(filteredFilteringFiles, "No filtering files")}

                {/* CSV Files Section */}
                <div
                    style={{
                        fontWeight: "bold",
                        padding: "4px 8px",
                        color: "#52c41a",
                        borderBottom: "2px solid #52c41a",
                        marginTop: 8,
                        marginBottom: 4,
                    }}
                >
                    <FileExcelOutlined style={{marginRight: 4}}/> CSV Files
                </div>
                {renderFileList(
                    filteredCsvFiles.filter(
                        (f) => !f.startsWith("search_filtering_logs-"),
                    ),
                    "No matching CSV files",
                )}
            </div>
        </Menu>
    );

    /* -------------------------- RENDER -------------------------- */
    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader
                    btnText="Refresh"
                    pageTitle="Trip Search Request"
                    headerButtons={
                        baseData?.osrmTripsList?.length > 0 && (
                            <Button onClick={showOptionsModal}>Display All Options</Button>
                        )
                    }
                />

                <Spin spinning={loading} size="large" tip="Loading trips data...">
                    <div
                        className="dashboard-content-container"
                        onScroll={handleScroll}
                        ref={scrollContainerRef}
                    >
                        <NewRequestForm
                            handleFindDriverTrips={handleFindDriverTrips}
                            loading={loading}
                            selectedTrip={selectedTrip}
                            searchLogFilesInput={
                                <Dropdown overlay={menu} trigger={["click"]}>
                                    <input
                                        type="text"
                                        placeholder="Search log files..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        style={{
                                            padding: "8px 12px",
                                            borderRadius: "6px",
                                            border: "1px solid #000000",
                                            width: "220px",
                                            height: "40px",
                                            outline: "none",
                                            marginBottom: "18px", // increased extra space below the input
                                        }}
                                        onFocus={(e) => (e.target.style.borderColor = "#1890ff")}
                                        onBlur={(e) => (e.target.style.borderColor = "#000000")}
                                    />
                                </Dropdown>
                            }
                        />

                        {baseData?.totalTripsIdentified > 0 &&
                            (() => {
                                const allTrips = baseData.matchingTrips || [];
                                const tDirect = allTrips.filter(
                                    (t) => t.primary && !t.secondary && !t.tertiary,
                                ).length;
                                const tOne = allTrips.filter(
                                    (t) => t.primary && t.secondary && !t.tertiary,
                                ).length;
                                const tTwo = allTrips.filter(
                                    (t) => t.primary && t.secondary && t.tertiary,
                                ).length;

                                const headerStyle = {
                                    fontSize: 13,
                                    fontWeight: 700,
                                    color: "#555",
                                    textTransform: "uppercase",
                                    letterSpacing: "0.05em",
                                    borderLeft: "3px solid #1890ff",
                                    paddingLeft: 8,
                                };
                                const countStyle = {fontWeight: 400, color: "#999"};

                                return (
                                    <Space
                                        size={3}
                                        style={{
                                            fontSize: "15px",
                                            paddingLeft: "30px",
                                            marginBottom: 16,
                                            alignItems: "center",
                                        }}
                                    >
                                        <Space size={16}>
                                            <div style={headerStyle}>
                                                Direct <span style={countStyle}>({tDirect})</span>
                                            </div>
                                            <div style={headerStyle}>
                                                1 Transfer <span style={countStyle}>({tOne})</span>
                                            </div>
                                            <div style={headerStyle}>
                                                2 Transfers <span style={countStyle}>({tTwo})</span>
                                            </div>
                                        </Space>
                                        <Divider
                                            type="vertical"
                                            style={{
                                                backgroundColor: "#ccc",
                                                height: "24px",
                                                margin: "0 12px",
                                            }}
                                        />
                                        <Space style={{fontSize: 14}}>
                                            <b>Duration Range:</b> {baseData.shortestDuration} -{" "}
                                            {baseData.longestDuration}
                                        </Space>
                                        <button
                                            type="button"
                                            title="Filter stage summary"
                                            onClick={() => setIsFilterSummaryModalVisible(true)}
                                            style={{
                                                width: 24,
                                                height: 24,
                                                borderRadius: "50%",
                                                border: "1px solid #1677ff",
                                                background: "#1677ff",
                                                color: "#fff",
                                                fontWeight: 700,
                                                fontSize: 14,
                                                lineHeight: "22px",
                                                textAlign: "center",
                                                cursor: "pointer",
                                                padding: 0,
                                            }}
                                        >
                                            !
                                        </button>
                                    </Space>
                                );
                            })()}

                        {/* TOP PAGINATION */}
                        {baseData?.matchingTrips?.length > PAGE_SIZE && (
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "center",
                                    margin: "0 0 16px",
                                }}
                            >
                                <Pagination
                                    current={currentPage}
                                    pageSize={PAGE_SIZE}
                                    total={baseData.matchingTrips.length}
                                    onChange={(page) => {
                                        setCurrentPage(page);
                                        scrollToTop();
                                    }}
                                    showSizeChanger={false}
                                    showTotal={(total, range) =>
                                        `${range[0]}-${range[1]} of ${total} trips`
                                    }
                                />
                            </div>
                        )}

                        <div className="new-request-card-outer-space">
                            {(() => {
                                const paged = (baseData?.matchingTrips || []).slice(
                                    (currentPage - 1) * PAGE_SIZE,
                                    currentPage * PAGE_SIZE,
                                );

                                const direct = paged.filter(
                                    (t) => t.primary && !t.secondary && !t.tertiary,
                                );
                                const oneXfer = paged.filter(
                                    (t) => t.primary && t.secondary && !t.tertiary,
                                );
                                const twoXfer = paged.filter(
                                    (t) => t.primary && t.secondary && t.tertiary,
                                );

                                const gridStyle = {
                                    display: "grid",
                                    gridTemplateColumns: "repeat(3, 1fr)",
                                    gap: "16px",
                                    alignItems: "stretch",
                                    marginBottom: 24,
                                };

                                const sectionHeader = (label, count) => (
                                    <div
                                        style={{
                                            fontSize: 13,
                                            fontWeight: 700,
                                            color: "#555",
                                            textTransform: "uppercase",
                                            letterSpacing: "0.05em",
                                            marginBottom: 10,
                                            marginTop: 4,
                                            borderLeft: "3px solid #1890ff",
                                            paddingLeft: 8,
                                        }}
                                    >
                                        {label}{" "}
                                        <span style={{fontWeight: 400, color: "#999"}}>
                      ({count})
                    </span>
                                    </div>
                                );

                                const WalkSegment = ({
                                                         duration,
                                                         distanceMiles,
                                                         showUberBadge = false,
                                                         providerName = null,
                                                     }) => {
                                    const normalizedProvider = String(
                                        providerName ?? "Uber",
                                    ).toLowerCase();
                                    const providerLabel =
                                        normalizedProvider === "lyft"
                                            ? "Lyft"
                                            : normalizedProvider === "waymo"
                                                ? "Waymo"
                                                : "Uber";
                                    const providerLogo =
                                        providerLogoMap[normalizedProvider] ?? providerLogoMap.uber;
                                    const hasDuration = Number(duration) > 0;
                                    const hasDistance = Number.isFinite(Number(distanceMiles));
                                    if (!hasDuration && !hasDistance && !showUberBadge)
                                        return null;
                                    const distanceText = hasDistance
                                        ? ` (${Number(distanceMiles).toFixed(2)} mi)`
                                        : "";
                                    return (
                                        <div className="trip-walk-segment">
                                            {!showUberBadge && (
                                                <img
                                                    src={walkingIcon}
                                                    alt="Walk"
                                                    className="trip-walk-icon"
                                                />
                                            )}
                                            <span>
                        {`${hasDuration ? formatMinutesToHHMMSS(duration) : ""}${distanceText}`.trim()}
                      </span>
                                            {showUberBadge && (
                                                <span
                                                    title="Ride on Demand"
                                                    className="ride-on-demand-badge"
                                                >
                          <img
                              src={providerLogo}
                              alt={`${providerLabel} logo`}
                              className="ride-on-demand-logo"
                          />
                          <span className="ride-on-demand-label">
                            {providerLabel}
                          </span>
                        </span>
                                            )}
                                        </div>
                                    );
                                };

                                const renderCard = (value, idx) =>
                                    (() => {
                                        const transferCount =
                                            value?.optionType ??
                                            (value?.tertiary ? 2 : value?.secondary ? 1 : 0);
                                        const transferLabel =
                                            transferCount === 0
                                                ? "Direct"
                                                : transferCount === 1
                                                    ? "1 transfer"
                                                    : "2 transfers";

                                        return (
                                            <Card
                                                key={idx}
                                                className="new-request-card"
                                                style={{
                                                    height: "100%",
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    position: "relative",
                                                }}
                                                bodyStyle={{
                                                    flex: 1,
                                                    display: "flex",
                                                    flexDirection: "column",
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        position: "absolute",
                                                        top: 10,
                                                        right: 10,
                                                        zIndex: 2,
                                                        pointerEvents: "none",
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        gap: 6,
                                                        alignItems: "flex-end",
                                                    }}
                                                >
                                                    {value?.tripKey && (
                                                        <div
                                                            style={{
                                                                fontSize: 11,
                                                                fontWeight: 700,
                                                                color: "#333",
                                                                backgroundColor: "rgba(255,255,255,0.9)",
                                                                padding: "4px 8px",
                                                                borderRadius: 6,
                                                                boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
                                                                maxWidth: 190,
                                                                overflow: "hidden",
                                                                textOverflow: "ellipsis",
                                                                whiteSpace: "nowrap",
                                                            }}
                                                            title={`TripKey: ${value.tripKey}`}
                                                        >
                                                            {value.tripKey}
                                                        </div>
                                                    )}
                                                    <Badge
                                                        count={transferLabel}
                                                        title="Transfer count"
                                                        style={{
                                                            backgroundColor: "#1677ff",
                                                            boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
                                                        }}
                                                    />
                                                </div>
                                                <Space
                                                    direction="vertical"
                                                    size={1}
                                                    style={{width: "100%", flex: 1}}
                                                >
                                                    <div>
                                                        <b>
                                                            Duration:{" "}
                                                            {formatMinutesToHHMMSS(
                                                                value.tripCumulativeDuration,
                                                            )}{" "}
                                                            (
                                                            {formatMinutesToHHMMSS(
                                                                value.riderTripDirectDuration,
                                                            )}{" "}
                                                            direct, Q=
                                                            {value.timeQuality})
                                                        </b>
                                                    </div>

                                                    <Space style={{marginBottom: 10}}>
                                                        <Button
                                                            onClick={() => handleOptionDisplayOnModal(value)}
                                                        >
                                                            Display on Map
                                                        </Button>
                                                        <Button
                                                            type="primary"
                                                            onClick={() =>
                                                                handleScheduleTrip(value.tripOption, value)
                                                            }
                                                        >
                                                            Schedule Trip
                                                        </Button>
                                                    </Space>

                                                    {/* Rider Origin Address */}
                                                    {(value.riderOriginAddress ||
                                                        value.tripOption?.riderOriginAddress) && (
                                                        <div
                                                            style={{
                                                                padding: "8px 12px",
                                                                backgroundColor: "#f5f5f5",
                                                                borderLeft: "3px solid #1890ff",
                                                                marginBottom: "8px",
                                                                fontSize: "12px",
                                                            }}
                                                        >
                                                            <strong>From:</strong>{" "}
                                                            {value.riderOriginAddress ||
                                                                value.tripOption?.riderOriginAddress}
                                                            {(value.originalDepartureTime || value.tripOption?.originalDepartureTime) && (
                                                                <span style={{
                                                                    marginLeft: 8,
                                                                    color: "#8c8c8c",
                                                                    fontWeight: "bold"
                                                                }}>
                                                                    (Dep: {formatIsoTimeToHHMMSS(value.originalDepartureTime || value.tripOption?.originalDepartureTime)})
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}

                                                    {(value.riderToTripOriginDuration > 0 ||
                                                            value.offerPreTransitRideOnDemand) &&
                                                        (() => {
                                                            const provider = value.offerPreTransitRideOnDemand
                                                                ? (value.startRideServiceName ??
                                                                    value.tripOption?.startRideServiceName ??
                                                                    value.startRideName ??
                                                                    value.tripOption?.startRideName)
                                                                : null;
                                                            return (
                                                                <WalkSegment
                                                                    duration={value.riderToTripOriginDuration}
                                                                    distanceMiles={
                                                                        value.riderToTripOriginDistance
                                                                    }
                                                                    showUberBadge={
                                                                        value.offerPreTransitRideOnDemand
                                                                    }
                                                                    providerName={provider}
                                                                />
                                                            );
                                                        })()}

                                                    {value.primary && (
                                                        <>
                                                            {(value.riderToTripOriginDuration > 0 ||
                                                                value.offerPreTransitRideOnDemand) && (
                                                                <Divider className="trip-section-divider"/>
                                                            )}
                                                            <CardInfo
                                                                value={value.primary}
                                                                tag="primary"
                                                                agencyLogos={agencyLogos}
                                                            />
                                                        </>
                                                    )}

                                                    {value.secondary && (
                                                        <>
                                                            <Divider className="trip-section-divider"/>
                                                            {value.primary?.transferWalkDuration > 0 && (
                                                                <>
                                                                    <WalkSegment
                                                                        duration={
                                                                            value.primary.transferWalkDuration
                                                                        }
                                                                    />
                                                                    <Divider className="trip-section-divider"/>
                                                                </>
                                                            )}
                                                            <CardInfo
                                                                value={value.secondary}
                                                                tag="secondary"
                                                                agencyLogos={agencyLogos}
                                                            />
                                                        </>
                                                    )}

                                                    {value.tertiary && (
                                                        <>
                                                            <Divider className="trip-section-divider"/>
                                                            {value.secondary?.transferWalkDuration > 0 && (
                                                                <>
                                                                    <WalkSegment
                                                                        duration={
                                                                            value.secondary.transferWalkDuration
                                                                        }
                                                                    />
                                                                    <Divider className="trip-section-divider"/>
                                                                </>
                                                            )}
                                                            <CardInfo
                                                                value={value.tertiary}
                                                                tag="tertiary"
                                                                agencyLogos={agencyLogos}
                                                            />
                                                        </>
                                                    )}

                                                    {(value.riderToTripDestinationDuration > 0 ||
                                                        value.offerPostTransitRideOnDemand) && (
                                                        <>
                                                            <Divider className="trip-section-divider"/>
                                                            {(() => {
                                                                const providerDest =
                                                                    value.offerPostTransitRideOnDemand
                                                                        ? (value.endRideServiceName ??
                                                                            value.tripOption?.endRideServiceName ??
                                                                            value.endRideName ??
                                                                            value.tripOption?.endRideName)
                                                                        : null;
                                                                return (
                                                                    <WalkSegment
                                                                        duration={
                                                                            value.riderToTripDestinationDuration
                                                                        }
                                                                        distanceMiles={
                                                                            value.riderToTripDestinationDistance
                                                                        }
                                                                        showUberBadge={
                                                                            value.offerPostTransitRideOnDemand
                                                                        }
                                                                        providerName={providerDest}
                                                                    />
                                                                );
                                                            })()}
                                                        </>
                                                    )}

                                                    {/* Rider Destination Address */}
                                                    {(value.riderDestinationAddress ||
                                                        value.tripOption?.riderDestinationAddress) && (
                                                        <div
                                                            style={{
                                                                padding: "8px 12px",
                                                                backgroundColor: "#f5f5f5",
                                                                borderLeft: "3px solid #ff4d4f",
                                                                marginTop: "8px",
                                                                fontSize: "12px",
                                                            }}
                                                        >
                                                            <strong>To:</strong>{" "}
                                                            {value.riderDestinationAddress ||
                                                                value.tripOption?.riderDestinationAddress}
                                                            {(value.originalArrivalTime || value.tripOption?.originalArrivalTime) && (
                                                                <span style={{
                                                                    marginLeft: 8,
                                                                    color: "#8c8c8c",
                                                                    fontWeight: "bold"
                                                                }}>
                                                                    (Arr: {formatIsoTimeToHHMMSS(value.originalArrivalTime || value.tripOption?.originalArrivalTime)})
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </Space>
                                            </Card>
                                        );
                                    })();

                                return (
                                    <>
                                        {direct.length > 0 && (
                                            <div>
                                                {sectionHeader("Direct Trips", direct.length)}
                                                <div style={gridStyle} className="trip-grid-3col">
                                                    {direct.map(renderCard)}
                                                </div>
                                            </div>
                                        )}
                                        {oneXfer.length > 0 && (
                                            <div>
                                                {sectionHeader("1 Transfer", oneXfer.length)}
                                                <div style={gridStyle} className="trip-grid-3col">
                                                    {oneXfer.map(renderCard)}
                                                </div>
                                            </div>
                                        )}
                                        {twoXfer.length > 0 && (
                                            <div>
                                                {sectionHeader("2 Transfers", twoXfer.length)}
                                                <div style={gridStyle} className="trip-grid-3col">
                                                    {twoXfer.map(renderCard)}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>

                        {baseData?.matchingTrips?.length > PAGE_SIZE && (
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "center",
                                    margin: "24px 0",
                                }}
                            >
                                <Pagination
                                    current={currentPage}
                                    pageSize={PAGE_SIZE}
                                    total={baseData.matchingTrips.length}
                                    onChange={(page) => {
                                        setCurrentPage(page);
                                        scrollToTop();
                                    }}
                                    showSizeChanger={false}
                                    showTotal={(total, range) =>
                                        `${range[0]}-${range[1]} of ${total} trips`
                                    }
                                />
                            </div>
                        )}

                        {isMapModalVisible && (
                            <TripOptionModal
                                visible={isMapModalVisible}
                                onCancel={cancelMapModal}
                                tripOption={tripOption}
                                requestData={requestData}
                            />
                        )}

                        {isOptionsMapModalVisible && (
                            <TripOptionsListMap
                                visible={isOptionsMapModalVisible}
                                onCancel={handleCancel}
                                baseData={baseData}
                                requestData={requestData}
                            />
                        )}

                        <Modal
                            className="compact-filter-summary-modal"
                            title={null}
                            open={isFilterSummaryModalVisible}
                            onCancel={() => setIsFilterSummaryModalVisible(false)}
                            footer={null}
                            width={360}
                            styles={{body: {padding: "4px 6px"}}}
                        >
                            <Table
                                className="compact-filter-summary-table"
                                pagination={false}
                                size="small"
                                dataSource={filterSummaryTableData}
                                rowKey="key"
                                columns={[
                                    {
                                        title: "Filter",
                                        dataIndex: "filter",
                                        key: "filter",
                                    },
                                    {
                                        title: "Trips Removed",
                                        dataIndex: "tripsRemoved",
                                        key: "tripsRemoved",
                                    },
                                ]}
                            />
                        </Modal>

                        {/* SCHEDULE PREVIEW MODAL */}
                        <Modal
                            title="Confirm Schedule Trip"
                            open={previewModal.visible}
                            width={920}
                            styles={{body: {maxHeight: "65vh", overflow: "auto"}}}
                            onCancel={() =>
                                setPreviewModal({...previewModal, visible: false})
                            }
                            footer={
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "flex-end",
                                        alignItems: "center",
                                        gap: 12,
                                    }}
                                >
                                    <Select
                                        className="select-patron-highlight"
                                        size="large"
                                        placeholder="Select Patron"
                                        value={previewModal.payload?.patronId || undefined}
                                        loading={patronsLoading}
                                        onChange={(value) =>
                                            setPreviewModal((prev) => ({
                                                ...prev,
                                                payload: {...(prev.payload || {}), patronId: value},
                                            }))
                                        }
                                        showSearch
                                        optionFilterProp="children"
                                        allowClear
                                    >
                                        {patrons.map((p) => (
                                            <Option key={p.patronAccountId} value={p.patronAccountId}>
                                                {p.patronAccountId} - {p.firstName} {p.lastName}
                                            </Option>
                                        ))}
                                    </Select>

                                    <Space align="center">
                                        <Button
                                            key="copy"
                                            icon={<CopyOutlined/>}
                                            onClick={() => {
                                                navigator.clipboard.writeText(
                                                    JSON.stringify(previewModal.payload, null, 2),
                                                );
                                                toast.success("Payload copied!");
                                            }}
                                        >
                                            Copy JSON
                                        </Button>
                                        <Button
                                            key="cancel"
                                            onClick={() =>
                                                setPreviewModal({...previewModal, visible: false})
                                            }
                                        >
                                            Cancel
                                        </Button>
                                        <Button
                                            key="confirm"
                                            type="primary"
                                            loading={scheduling}
                                            disabled={!previewModal.payload?.patronId}
                                            onClick={confirmScheduleTrip}
                                        >
                                            Confirm & Schedule
                                        </Button>
                                    </Space>
                                </div>
                            }
                        >
                            <div>
                <pre
                    style={{
                        background: "#f6f8fa",
                        padding: "12px",
                        borderRadius: "6px",
                        fontSize: "13px",
                        border: "1px solid #e1e4e8",
                        whiteSpace: "pre-wrap",
                    }}
                >
                  {JSON.stringify(
                      (() => {
                          if (!previewModal.payload) return {};
                          const {patronId, ...rest} = previewModal.payload;
                          return patronId ? {patronId, ...rest} : rest;
                      })(),
                      null,
                      2,
                  )}
                </pre>
                            </div>
                        </Modal>

                        {/* SCROLL TO TOP FAB */}
                        {showScrollTopButton && (
                            <Button
                                type="primary"
                                shape="circle"
                                icon={<UpCircleOutlined style={{fontSize: "24px"}}/>}
                                size="large"
                                onClick={scrollToTop}
                                style={{
                                    position: "fixed",
                                    bottom: "30px",
                                    right: "30px",
                                    width: "50px",
                                    height: "50px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
                                    zIndex: 1000,
                                }}
                            />
                        )}
                    </div>
                </Spin>
            </div>
        </>
    );
};

export default NewRequests;

/* ------------------------------------------------------------------ */
/* -------------------------- CARD INFO COMPONENT ------------------- */
/* ------------------------------------------------------------------ */
const CardInfo = ({value, tag, agencyLogos}) => {
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [logoLoadError, setLogoLoadError] = useState(false);

    const showModal = () => setIsModalVisible(true);

    const toHHMMSS = (time) => {
        if (!time) return "";
        const str = String(time);
        if (str.includes("T")) {
            const isoTime = str.split("T")[1]?.replace("Z", "") ?? "";
            return isoTime.length >= 8 ? isoTime.slice(0, 8) : isoTime;
        }
        const parts = str.split(":");
        if (parts.length >= 3) return `${parts[0]}:${parts[1]}:${parts[2]}`;
        if (parts.length === 2) return `${parts[0]}:${parts[1]}:00`;
        return str;
    };

    const addedDelaySeconds = Number(value?.addedDelay ?? 0);
    const hasAddedDelay =
        Number.isFinite(addedDelaySeconds) && addedDelaySeconds > 0;

    const renderTimeWithDelay = (originalTime, adjustedTime) => {
        const original = toHHMMSS(originalTime);
        if (!original) return "";

        if (!hasAddedDelay) {
            return original;
        }

        const adjusted = toHHMMSS(adjustedTime);
        if (!adjusted || adjusted === original) {
            return original;
        }

        return (
            <>
                {original}{" "}
                <span style={{color: "#1890ff", fontWeight: "bold"}}>
          ({adjusted})
        </span>
            </>
        );
    };

    const delayBadgeTime = hasAddedDelay
        ? `${String(Math.floor(addedDelaySeconds / 60)).padStart(2, "0")}:${String(
            Math.floor(addedDelaySeconds % 60),
        ).padStart(2, "0")}`
        : "00:00";

    const isFlexibleTrip = value.fixedTrip === false;
    const flexibleLastNodeIndex = (value.tripNodes?.length ?? 0) - 1;
    const adjustedFromArrayDeparture =
        value.adjustedDepartureArrivalDateTimes?.[0] ?? null;
    const adjustedFromArrayArrival =
        value.adjustedDepartureArrivalDateTimes?.[1] ?? null;

    const shouldShowAdjustedInDetails = (type, idx) => {
        if (!hasAddedDelay) return false;
        if (!isFlexibleTrip) return true;

        if (type === "departure") {
            return idx === 0;
        }

        if (type === "arrival") {
            return idx === flexibleLastNodeIndex;
        }

        return false;
    };

    const columns = [
        {title: "Node ID", dataIndex: "agencyNodeId", key: "id"},
        {
            title: "Arrival Time",
            dataIndex: "arrivalTime",
            key: "arr",
            render: (txt, _, idx) => {
                const adjustedArrival =
                    isFlexibleTrip && idx === flexibleLastNodeIndex
                        ? adjustedFromArrayArrival
                        : value.tripNodes?.[idx]?.delayedDestinationArrivalTime;
                return renderTimeWithDelay(
                    txt,
                    shouldShowAdjustedInDetails("arrival", idx) ? adjustedArrival : null,
                );
            },
        },
        {
            title: "Departure Time",
            dataIndex: "departureTime",
            key: "dep",
            render: (txt, _, idx) => {
                const adjustedDeparture =
                    isFlexibleTrip && idx === 0
                        ? adjustedFromArrayDeparture
                        : value.tripNodes?.[idx]?.delayedOriginDepartureTime;
                return renderTimeWithDelay(
                    txt,
                    shouldShowAdjustedInDetails("departure", idx)
                        ? adjustedDeparture
                        : null,
                );
            },
        },
        {title: "Rank", dataIndex: "rank", key: "rank"},
        {
            title: "Cum. Dist.",
            dataIndex: "cumDistance",
            key: "dist",
            render: () => "-",
        },
        {
            title: "Cum. Time",
            dataIndex: "cumTime",
            key: "time",
            render: (v) =>
                Number.isFinite(Number(v)) ? `${Math.round(Number(v))} min` : "0 min",
        },
        {title: "Status", dataIndex: "status", key: "status"},
        {title: "Lat", dataIndex: ["agencyNode", "latitude"], key: "lat"},
        {title: "Lng", dataIndex: ["agencyNode", "longitude"], key: "lng"},
    ];

    const agencyId = value.agencyAccountId || value.patronAgencyAccountId;
    const agencyIdLabel = agencyId != null ? String(agencyId) : "";
    // agencyLogos is keyed by accountId (parent account), not agencyAccountId.
    // Resolve it from the first tripNode's nested accountId, fallback to agencyAccountId.
    const logoAccountId =
        value.tripNodes?.[0]?.agencyNode?.agencyAccount?.account?.accountId ??
        agencyId;
    const logoUrl = agencyLogos[String(logoAccountId)];
    const shouldShowAgencyLogo = !isFlexibleTrip && !!logoUrl && !logoLoadError;
    const depTime = renderTimeWithDelay(
        value.originDepartureTime,
        adjustedFromArrayDeparture,
    );
    const arrTime = renderTimeWithDelay(
        value.destinationArrivalTime,
        adjustedFromArrayArrival,
    );
    return (
        <div className="trip-leg-section">
            {/* ── Agency header row ── */}
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    marginBottom: 8,
                }}
            >
                {isFlexibleTrip ? (
                    <img
                        src={flexibleTripCarImage}
                        alt="Flexible Trip"
                        style={{
                            height: 36,
                            width: 36,
                            objectFit: "contain",
                            flexShrink: 0,
                        }}
                    />
                ) : shouldShowAgencyLogo ? (
                    <img
                        src={logoUrl}
                        alt={agencyIdLabel}
                        style={{height: 36, objectFit: "contain", flexShrink: 0}}
                        onError={() => setLogoLoadError(true)}
                    />
                ) : (
                    <div
                        style={{
                            width: 36,
                            height: 36,
                            borderRadius: 4,
                            background: "#f0f0f0",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 10,
                            color: "#999",
                            flexShrink: 0,
                        }}
                    >
                        {agencyIdLabel.substring(0, 3)}
                    </div>
                )}
                <span style={{fontWeight: 600, fontSize: 14}}>
          {value.routeId && `${value.routeId} | `}
                    {value.routeLongName ||
                        value.tripId ||
                        value.az3TripId ||
                        "Flexible Trip"}
                    {value.tripDirection && (
                        <span style={{color: "#4d4d4d", fontWeight: 700}}>
              {" "}
                            | {value.tripDirection}
            </span>
                    )}
        </span>
            </div>
            {hasAddedDelay && (
                <div style={{marginBottom: 6}}>
                    <Badge
                        count={`Delay +${delayBadgeTime}`}
                        style={{backgroundColor: "#1890ff"}}
                    />
                </div>
            )}
            <Button
                size="small"
                type="default"
                onClick={showModal}
                style={{
                    marginBottom: 6,
                    borderRadius: 8,
                    fontWeight: 600,
                    borderColor: "#b7c6de",
                    color: "#123a6f",
                    backgroundColor: "#f5f8ff",
                    height: 28,
                    paddingInline: 12,
                }}
            >
                Details
            </Button>

            {/* ── Times row ── */}
            <div className="trip-leg-row">
                <div className="trip-leg-col trip-leg-col-origin">
                    <img
                        src={originMarkerIcon}
                        alt="Origin"
                        className="trip-leg-marker-icon"
                    />
                    <div>
                        <div style={{fontSize: 15, fontWeight: 600, marginBottom: 2}}>
                            {depTime}
                        </div>
                        <div
                            style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: "#2e2e2e",
                                marginTop: 0,
                            }}
                        >
                            {value.originNodeLocation || value.originNodeDescription}
                        </div>
                    </div>
                </div>

                <div className="trip-leg-col trip-leg-col-destination">
                    <img
                        src={destinationMarkerIcon}
                        alt="Destination"
                        className="trip-leg-marker-icon"
                    />
                    <div>
                        <div style={{fontSize: 15, fontWeight: 600, marginBottom: 2}}>
                            {arrTime}
                        </div>
                        <div
                            style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: "#2e2e2e",
                                marginTop: 0,
                            }}
                        >
                            {value.destinationNodeLocation ||
                                value.destinationNodeDescription}
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Duration & Fare ── */}
            <div style={{fontSize: 13}}>
                <span style={{fontWeight: 600}}>Duration: </span>
                {formatMinutesToHHMMSS(value.tripDuration)}
            </div>
            <div style={{fontSize: 13}}>
                <span style={{fontWeight: 600}}>Fare: </span>$ {value.calculatedFare}
            </div>

            {/* ── Transfer wait (not shown on last leg) ── */}
            {tag !== "tertiary" && Number(value.transferWaitTime) > 0 && (
                <div style={{fontSize: 13, marginTop: 4}}>
                    <span style={{fontWeight: 600}}>Transfer Wait: </span>
                    {formatMinutesToHHMMSS(value.transferWaitTime)}
                </div>
            )}

            {/* ── Driver impact (optional) ── */}
            {value.driverTripDistance && (
                <div style={{fontSize: 12, color: "#666", marginTop: 4}}>
                    <b>Driver Impact:</b> {value.driverTripDirectDistance}→
                    {value.driverTripDistance} mi &nbsp;|&nbsp;
                    {value.driverTripDirectDuration}→{value.driverTripDuration} min
                </div>
            )}

            {/* ── Details modal ── */}
            <Modal
                title="Trip Node Details"
                open={isModalVisible}
                onCancel={() => setIsModalVisible(false)}
                footer={null}
                width={1100}
                styles={{body: {maxHeight: "60vh", overflowY: "auto"}}}
            >
                <Table
                    dataSource={Array.isArray(value.tripNodes) ? value.tripNodes : []}
                    columns={columns}
                    pagination={false}
                />
            </Modal>
        </div>
    );
};
