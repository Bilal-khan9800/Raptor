import React, {useEffect, useMemo, useState} from "react";
import DashboardHeader from "../../components/DashboardHeader";
import axios from "../../utils/axios";
import {useLocation, useNavigate, useSearchParams} from "react-router-dom";
import "./styles.css";
import {Button, Calendar, Dropdown, Input, Modal, Pagination, Radio, Spin, Table, Tooltip,} from "antd";
import {toast} from "react-toastify";
import ShapePointsMapModal from "../../components/ShapePointsMapModal";
import "react-toastify/dist/ReactToastify.css";
import {Resizable} from "react-resizable";
import "react-resizable/css/styles.css";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import io from "socket.io-client";

dayjs.extend(utc);
dayjs.extend(timezone);

const getHeaderBasedWidth = (title) => {
    const label = typeof title === "string" ? title : "";
    return Math.max(110, label.length * 11 + 40);
};

const parseClockToMinutes = (clockValue) => {
    if (!clockValue) return null;
    const raw = String(clockValue);
    const timePart = raw.includes("T")
        ? raw.split("T")[1]?.replace("Z", "")
        : raw;
    if (!timePart) return null;

    const parts = timePart.split(":");
    if (parts.length < 2) return null;

    const hh = Number(parts[0]);
    const mm = Number(parts[1]);
    const ss = Number(parts[2] ?? 0);

    if (!Number.isFinite(hh) || !Number.isFinite(mm) || !Number.isFinite(ss))
        return null;
    return hh * 60 + mm + ss / 60;
};

const getFiniteNumber = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeTripNodesForDisplay = (nodes = []) => {
    if (!Array.isArray(nodes) || nodes.length === 0) return [];

    const baseDistance = getFiniteNumber(nodes[0]?.cumDistance, 0);
    const baseCumTime = getFiniteNumber(nodes[0]?.cumTime, 0);
    const baseClock = parseClockToMinutes(
        nodes[0]?.departureTime ?? nodes[0]?.arrivalTime,
    );

    return nodes.map((node, index) => {
        const rawDistance = getFiniteNumber(node?.cumDistance, baseDistance);
        const relativeDistance = Math.max(0, rawDistance - baseDistance);

        const rawCumTime = getFiniteNumber(node?.cumTime, baseCumTime);
        let relativeCumMinutes = Math.max(0, rawCumTime - baseCumTime);

        const nodeClock = parseClockToMinutes(
            node?.departureTime ?? node?.arrivalTime,
        );
        if (baseClock != null && nodeClock != null) {
            let diff = nodeClock - baseClock;
            if (diff < 0) diff += 24 * 60;
            relativeCumMinutes = Math.max(0, diff);
        }

        return {
            ...node,
            cumDistance: index === 0 ? 0 : relativeDistance,
            cumTime: index === 0 ? 0 : relativeCumMinutes,
            timeToDestination: getFiniteNumber(node?.timeToDestination, 0),
            stopPenalty: getFiniteNumber(node?.stopPenalty, 0),
        };
    });
};

const ResizableTitle = (props) => {
    const {onResize, width, ...restProps} = props;

    if (!width) {
        return <th {...restProps} />;
    }

    return (
        <Resizable
            width={width}
            height={0}
            handle={
                <span
                    className="trip-details-resize-handle"
                    onClick={(event) => event.stopPropagation()}
                />
            }
            onResize={onResize}
            draggableOpts={{enableUserSelectHack: false}}
        >
            <th {...restProps} />
        </Resizable>
    );
};

const TripsTable = () => {
    const [tripsData, setTripsData] = useState([]);
    const [selectedShapeID, setSelectedShapeID] = useState(null);
    const [selectedTrip, setSelectedTrip] = useState(null);
    const [isMapModalVisible, setIsMapModalVisible] = useState(false);
    const [isCalendarModalVisible, setIsCalendarModalVisible] = useState(false);
    const [calendarServiceDates, setCalendarServiceDates] = useState([]);
    const [, setSelectedCalendarServiceId] = useState(null);
    const [tripFilter, setTripFilter] = useState(0);
    const [searchTripText, setSearchTripText] = useState("");
    const [debouncedSearchTripText, setDebouncedSearchTripText] = useState("");

    const [currpage, setCurrentPage] = useState(1);
    const [totpage, setTotalPage] = useState(1);

    const [isTripDetailsModalVisible, setIsTripDetailsModalVisible] =
        useState(false);
    const [tripNodesData, setTripNodesData] = useState([]);
    const [tripDetailsLoading, setTripDetailsLoading] = useState(false);

    const [currentTripForUpdate, setCurrentTripForUpdate] = useState(null);
    const [updatedTripData, setUpdatedTripData] = useState(null);
    const [timeZone, setTimeZone] = useState("");
    const [loading, setLoading] = useState(false);
    const [, setIsFixedTrip] = useState(false);
    const [tripDetailsColumnWidths, setTripDetailsColumnWidths] = useState({});

    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const routeId = location.state?.routeId ?? undefined;
    const agencyRouteId = location.state?.agencyRouteId ?? undefined;
    const routeName = location.state?.routeName ?? undefined;
    const agencyLogo = location.state?.agencyLogo ?? undefined;
    const agencyId = location.state?.agencyId ?? undefined;
    const agencyNodeId =
        location.state?.agencyNodeId ??
        searchParams.get("agencyNodeId") ??
        undefined;

    const handleShowMap = (record) => {
        setSelectedShapeID(record?.shapeId);
        setSelectedTrip(record);
        setIsMapModalVisible(true);
    };

    const convertToTimeZone = (posixTime, timeZone) => {
        if (!posixTime || !timeZone) return null;
        return dayjs.unix(posixTime.low).tz(timeZone).format("HH:mm:ss");
    };

    const handleShowCalendar = async (serviceId) => {
        try {
            const response = await axios.get(`/api/calendarservice`, {
                params: {serviceId},
            });
            setCalendarServiceDates(response.data.calendarServiceDates || []);
            setSelectedCalendarServiceId(serviceId);
            setIsCalendarModalVisible(true);
        } catch (error) {
            toast.error("Failed to fetch calendar service data", error);
        }
    };

    const handleShowTripDetails = async (trip) => {
        setTripDetailsLoading(true);

        try {
            const response = await axios.get(`/api/tripnode`, {
                params: {
                    tripId: trip.id,
                    showSystemNodes: false,
                    showAgencyNodes: true,
                },
            });

            setTripNodesData(response.data.tripNodes);
            setTimeZone(trip.route.routeAccount.timeZone);
            setIsFixedTrip(trip.fixedTrip);
            setCurrentTripForUpdate({
                agency: trip.route.routeAccount.agencyAccountId,
                routeId: trip.route.routeId,
                tripId: trip.tripId,
            });
            setIsTripDetailsModalVisible(true);
        } catch (error) {
            toast.error("Failed to fetch trip details", error);
        } finally {
            setTripDetailsLoading(false);
        }
    };

    const handlePageChange = (page) => {
        setCurrentPage(page);
    };

    const handleSearch = () => {
        setDebouncedSearchTripText(searchTripText.trim());
        setCurrentPage(1);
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
            const params = {
                routeId: routeId ?? "",
                getCurrentTrips: tripFilter,
                agencyTripId: debouncedSearchTripText ?? "",
                agencyNodeId: agencyNodeId ?? "",
            };

            const response = await axios.get(`/api/trip/pagecount`, {params});
            setTotalPage(response.data.tripsCount);
        } catch (error) {
            // Handle 404 gracefully - no trips found is not an error
            if (error.response?.status === 404) {
                setTotalPage(0);
            } else {
                toast.error("Error fetching Page Count");
            }
        }
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const params = {
                pageNumber: currpage,
                routeId: routeId ?? "",
                getCurrentTrips: tripFilter,
                agencyTripId: debouncedSearchTripText ?? "",
                agencyNodeId: agencyNodeId ?? "",
            };

            console.log("Fetching trips with params:", params);
            const response = await axios.get(`/api/trip`, {params});
            console.log("Trips response:", response.data);
            setTripsData(response.data.trips || []);
        } catch (error) {
            // Handle 404 gracefully - no trips found is not an error
            if (
                error.response?.status === 404 &&
                error.response?.data?.message === "No Trips Found"
            ) {
                setTripsData([]);
                // Silently handle - no error toast for "no trips found"
            } else {
                console.error("Error fetching trips:", error);
                setTripsData([]);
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
            setDebouncedSearchTripText(searchTripText.trim());
            setCurrentPage(1);
        }, 800);

        return () => clearTimeout(timer);
    }, [searchTripText]);

    useEffect(() => {
        console.log("TripsTable useEffect triggered:", {
            routeId,
            currpage,
            tripFilter,
            agencyNodeId,
            debouncedSearchTripText,
        });
        GetPagination();
        fetchData();
    }, [currpage, routeId, tripFilter, agencyNodeId, debouncedSearchTripText]);

    // WebSocket effect for real-time trip updates
    useEffect(() => {
        let socket;
        let intervalId;

        if (isTripDetailsModalVisible && currentTripForUpdate) {
            const socketUrl =
                import.meta.env.VITE_PUBLIC_URL_WEB_SOCKET || "ws://localhost:4000";
            console.log("Connecting to WebSocket:", socketUrl);
            socket = io(socketUrl, {
                withCredentials: true,
            });

            socket.on("connect", () => {
                console.log("WebSocket connected");
                // Emit tripsPageLoaded to activate real-time fetching
                socket.emit("tripsPageLoaded");
            });

            // Function to emit the update event
            const emitUpdateEvent = () => {
                console.log("Emitting tripRealTimeUpdate:", currentTripForUpdate);
                socket.emit("tripRealTimeUpdate", JSON.stringify(currentTripForUpdate));
            };

            // Initial emission after a short delay to ensure connection is ready
            setTimeout(emitUpdateEvent, 500);

            // Set up interval for recurring emissions (every 2 minutes = 120000 ms)
            intervalId = setInterval(emitUpdateEvent, 120000);

            // Listen for the response event
            socket.on("updatedTrip", (data) => {
                console.log("Received updatedTrip:", data);
                const parsedData = JSON.parse(data);
                if (parsedData.updatedData) {
                    // Make sure we're storing an object, not a string
                    const tripData =
                        typeof parsedData.updatedData === "string"
                            ? JSON.parse(parsedData.updatedData)
                            : parsedData.updatedData;

                    console.log("Setting updatedTripData:", tripData);
                    setUpdatedTripData(tripData);
                }
            });

            socket.on("error", (error) => {
                console.error("WebSocket error:", error);
            });
        }

        // Cleanup function to clear interval and disconnect socket when component unmounts or dependencies change
        return () => {
            if (intervalId) {
                clearInterval(intervalId);
            }
            if (socket) {
                socket.disconnect();
            }
        };
    }, [isTripDetailsModalVisible, currentTripForUpdate]);

    const columns = [
        {
            title: "AZ3 Trip ID",
            dataIndex: "id",
            key: "id",
            render: (text, record) => (
                <span
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                        paddingLeft: record.isLive ? "0px" : "0",
                    }}
                >
          {record.isLive && (
              <svg
                  style={{
                      position: "absolute",
                      left: "-1px",
                      top: "50%",
                      transform: "translateY(-50%)",
                  }}
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 48 48"
              >
                  <circle cx="24" cy="24" r="6" fill="#f44336"></circle>
                  <path
                      fill="#f44336"
                      d="M17.09,16.789L14.321,13.9C11.663,16.448,10,20.027,10,24s1.663,7.552,4.321,10.1l2.769-2.889 C15.19,29.389,14,26.833,14,24C14,21.167,15.19,18.61,17.09,16.789z"
                  ></path>
                  <path
                      fill="#f44336"
                      d="M33.679,13.9l-2.769,2.889C32.81,18.611,34,21.167,34,24c0,2.833-1.19,5.389-3.09,7.211l2.769,2.889 C36.337,31.552,38,27.973,38,24S36.337,16.448,33.679,13.9z"
                  ></path>
                  <g>
                      <path
                          fill="#f44336"
                          d="M11.561,11.021l-2.779-2.9C4.605,12.125,2,17.757,2,24s2.605,11.875,6.782,15.879l2.779-2.9 C8.142,33.701,6,29.1,6,24S8.142,14.299,11.561,11.021z"
                      ></path>
                      <path
                          fill="#f44336"
                          d="M39.218,8.121l-2.779,2.9C39.858,14.299,42,18.9,42,24s-2.142,9.701-5.561,12.979l2.779,2.9 C43.395,35.875,46,30.243,46,24S43.395,12.125,39.218,8.121z"
                      ></path>
                  </g>
              </svg>
          )}
                    {text}
        </span>
            ),
        },
        {
            title: "Agency Trip ID",
            dataIndex: "tripId",
            key: "tripId",
        },
        {
            title: "Trip Name",
            dataIndex: "tripName",
            key: "tripName",
            render: (text) =>
                text ? text : <span style={{color: "gray"}}>none</span>,
        },
        {
            title: "Departure Time",
            dataIndex: "departureTime",
            key: "departureTime",
            render: (text) =>
                text ? text : <span style={{color: "gray"}}>none</span>,
        },
        {
            title: "Status",
            dataIndex: "status",
            key: "status",
        },
        {
            title: "Head Sign",
            dataIndex: "headSign",
            key: "headSign",
        },
        {
            title: "Direction",
            dataIndex: "direction",
            key: "direction",
        },
        {
            title: "Origin Node",
            dataIndex: "originNode",
            key: "originNode",
            render: (node) =>
                node?.agencyNodeId ? (
                    <span>
            {node.agencyNodeName || <span style={{color: "gray"}}>none</span>}
                        ({node.agencyNodeId})
          </span>
                ) : (
                    <span style={{color: "gray"}}>none</span>
                ),
        },
        {
            title: "Destination Node",
            dataIndex: "destinationNode",
            key: "destinationNode",
            render: (node) =>
                node?.agencyNodeId ? (
                    <span>
            {node.agencyNodeName || <span style={{color: "gray"}}>none</span>}
                        ({node.agencyNodeId})
          </span>
                ) : (
                    <span style={{color: "gray"}}>none</span>
                ),
        },
        {
            title: "Actions",
            key: "actions",
            render: (_, record) => (
                <Dropdown
                    menu={{
                        items: [
                            {
                                key: "viewMap",
                                label: "View Trip Shape",
                                onClick: () => handleShowMap(record),
                            },
                            {
                                key: "viewDetails",
                                label: "Show Trip Details",
                                onClick: () => handleShowTripDetails(record),
                            },
                            {
                                key: "viewCalendar",
                                label: "Show Calendar Services",
                                onClick: () => handleShowCalendar(record.serviceId),
                            },
                        ],
                    }}
                >
                    <Button>Actions</Button>
                </Dropdown>
            ),
        },
    ];

    const dateCellRender = (value) => {
        const dateString = value.format("YYYY-MM-DD");
        const minDate = calendarServiceDates.length
            ? calendarServiceDates[0]
            : null;
        const maxDate = calendarServiceDates.length
            ? calendarServiceDates[calendarServiceDates.length - 1]
            : null;

        const isOutOfRange =
            (minDate && value.isBefore(dayjs(minDate), "day")) ||
            (maxDate && value.isAfter(dayjs(maxDate), "day"));

        const isAvailable = calendarServiceDates.some(
            (date) => date === dateString,
        );

        const cellStyle = {
            backgroundColor: isAvailable
                ? "#85C1E9"
                : isOutOfRange
                    ? "#D3D3D3"
                    : "#F1948A",
            color: "white",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "35%",
            borderRadius: "4px",
        };

        return <div style={cellStyle}>{value.date()}</div>;
    };

    const handleTripDetailsColumnResize =
        (columnKey) =>
            (_, {size}) => {
                setTripDetailsColumnWidths((previous) => ({
                    ...previous,
                    [columnKey]: Math.max(size.width, 90),
                }));
            };

    const tripDetailsColumns = [
        {
            title: "Stop Description",
            key: "agencyNodeDescription",
            render: (_, record) =>
                record.agencyNode ? (
                    <>
                        {record.agencyNode.agencyNodeId} (
                        {record.agencyNode.agencyNodeName ? (
                            record.agencyNode.agencyNodeName
                        ) : (
                            <span style={{color: "gray"}}>none</span>
                        )}
                        )
                    </>
                ) : (
                    <span style={{color: "gray"}}>none</span>
                ),
        },
        {
            title: "Status",
            dataIndex: "status",
            key: "status",
        },
        {
            title: "Arrival Time",
            dataIndex: "arrivalTime",
            key: "arrivalTime",
            render: (text, record) => {
                const tripData =
                    typeof updatedTripData === "string"
                        ? JSON.parse(updatedTripData)
                        : updatedTripData;

                if (!tripData) {
                    return text || <span style={{color: "gray"}}>none</span>;
                }

                // Determine key based on sequence type
                const useNodeId = tripData.hasSequence === false;
                const key = useNodeId
                    ? record.agencyNode?.agencyNodeId
                    : String(record.rank);

                const update = tripData[key];
                const timeValue = update?.arrival?.time?.low;
                const updatedTime = timeValue
                    ? convertToTimeZone({low: timeValue}, timeZone)
                    : null;

                if (updatedTime) {
                    console.log(
                        `Arrival Time - Record: ${record.rank}, Key: ${key}, UpdatedTime: ${updatedTime}`,
                    );
                }

                return (
                    <>
                        {text || <span style={{color: "gray"}}>none</span>}
                        {updatedTime && (
                            <Tooltip title="Updated Arrival Time" placement="top">
                                {" "}
                                (
                                <span style={{color: "red", fontWeight: "bold"}}>
                  {updatedTime}
                </span>
                                )
                            </Tooltip>
                        )}
                    </>
                );
            },
        },
        {
            title: "Departure Time",
            dataIndex: "departureTime",
            key: "departureTime",
            render: (text, record) => {
                const tripData =
                    typeof updatedTripData === "string"
                        ? JSON.parse(updatedTripData)
                        : updatedTripData;

                if (!tripData)
                    return text || <span style={{color: "gray"}}>none</span>;

                // Determine key based on sequence type
                const useNodeId = tripData.hasSequence === false;
                const key = useNodeId
                    ? record.agencyNode?.agencyNodeId
                    : String(record.rank);

                const update = tripData[key];
                const timeValue = update?.departure?.time?.low;
                const updatedTime = timeValue
                    ? convertToTimeZone({low: timeValue}, timeZone)
                    : null;

                return (
                    <>
                        {text || <span style={{color: "gray"}}>none</span>}
                        {updatedTime && (
                            <Tooltip title="Updated Departure Time" placement="top">
                                {" "}
                                (
                                <span style={{color: "red", fontWeight: "bold"}}>
                  {updatedTime}
                </span>
                                )
                            </Tooltip>
                        )}
                    </>
                );
            },
        },
        {
            title: "Rank",
            dataIndex: "rank",
            key: "rank",
        },
        {
            title: "Cumulative Distance",
            dataIndex: "cumDistance",
            key: "cumDistance",
            render: (value) =>
                value ? (
                    `${Number(value).toFixed(2)} miles`
                ) : (
                    <span style={{color: "gray"}}>0 miles</span>
                ),
        },
        {
            title: "Time To Destination",
            dataIndex: "timeToDestination",
            key: "timeToDestination",
            render: (value) =>
                Number.isFinite(Number(value)) ? (
                    `${Number(value).toFixed(1)} minutes`
                ) : (
                    <span style={{color: "gray"}}>0 minutes</span>
                ),
        },
        {
            title: "Stop Penalty",
            dataIndex: "stopPenalty",
            key: "stopPenalty",
            render: (value) =>
                Number.isFinite(Number(value)) ? (
                    `${Number(value).toFixed(1)} minutes`
                ) : (
                    <span style={{color: "gray"}}>0 minutes</span>
                ),
        },
        {
            title: "Cummulativ Time",
            dataIndex: "cumTime",
            key: "cumTime",
            render: (value) =>
                Number.isFinite(Number(value)) ? (
                    `${Number(value).toFixed(1)} minutes`
                ) : (
                    <span style={{color: "gray"}}>0 minutes</span>
                ),
        },
    ];

    const normalizedTripNodesData = useMemo(
        () => normalizeTripNodesForDisplay(tripNodesData),
        [tripNodesData],
    );

    const mergedTripDetailsColumns = tripDetailsColumns.map((column, index) => {
        const columnKey =
            column.key || column.dataIndex || `trip-details-col-${index}`;
        const width =
            tripDetailsColumnWidths[columnKey] || getHeaderBasedWidth(column.title);

        return {
            ...column,
            width,
            onHeaderCell: () => ({
                className: "trip-details-resizable-header",
                width,
                onResize: handleTripDetailsColumnResize(columnKey),
            }),
        };
    });

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader
                    btnText="Refresh"
                    pageTitle={routeId ? "Trips for Route" : "Trips Table"}
                />
                <Spin spinning={loading}>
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
                            {routeId && (
                                <div
                                    style={{display: "flex", alignItems: "center", gap: "8px"}}
                                >
                                    {agencyLogo && (
                                        <img
                                            src={agencyLogo}
                                            style={{
                                                height: "30px",
                                                width: "auto",
                                                verticalAlign: "middle",
                                                display: "inline-block",
                                            }}
                                            alt="Agency Logo"
                                        />
                                    )}
                                    <span>
                    {agencyId && `${agencyId}`}
                                        {agencyId && agencyRouteId && " - "}
                                        {agencyRouteId && `${agencyRouteId}`}
                                        {agencyRouteId && routeName && " - "}
                                        {routeName && `${routeName}`}
                  </span>
                                </div>
                            )}
                            <div
                                style={{
                                    display: "flex",
                                    gap: "12px",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                }}
                            >
                                <Radio.Group
                                    value={tripFilter}
                                    onChange={(e) => {
                                        setTripFilter(Number(e.target.value));
                                        setCurrentPage(1);
                                    }}
                                    disabled={loading}
                                >
                                    <Radio value={0}>Show All Trips</Radio>
                                    <Radio value={1}>Show Upcoming Trips</Radio>
                                    <Radio value={2}>Show Current Day Trips</Radio>
                                </Radio.Group>
                                <div style={{display: "flex", gap: "0"}}>
                                    <Input
                                        placeholder="Search by Agency Trip ID or AZ3 Trip ID"
                                        value={searchTripText}
                                        onChange={(e) => setSearchTripText(e.target.value)}
                                        onPressEnter={handleSearch}
                                        disabled={loading}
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
                                        onClick={handleSearch}
                                        disabled={loading}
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
                                scroll={{x: "max-content", y: 470}}
                                rowClassName={(record, index) =>
                                    index % 2 === 0 ? "row-even" : "row-odd"
                                }
                                dataSource={tripsData}
                                loading={loading}
                                size="small"
                            />
                        </div>

                        <div className="pagination-container">
                            <Pagination
                                current={currpage}
                                total={totpage}
                                pageSize={10}
                                showQuickJumper
                                showSizeChanger={false}
                                onChange={handlePageChange}
                                disabled={loading}
                            />
                        </div>
                    </div>
                </Spin>
            </div>

            <ShapePointsMapModal
                isVisible={isMapModalVisible}
                onClose={() => setIsMapModalVisible(false)}
                shapeId={selectedShapeID}
                tripId={selectedTrip?.id}
                currentTrip={selectedTrip}
            />

            <Modal
                title="Calendar Services"
                open={isCalendarModalVisible}
                onCancel={() => setIsCalendarModalVisible(false)}
                footer={null}
                width={400}
            >
                <Calendar
                    dateCellRender={dateCellRender}
                    disabledDate={(currentDate) => {
                        const minDate = calendarServiceDates.length
                            ? calendarServiceDates[0]
                            : null;
                        const maxDate = calendarServiceDates.length
                            ? calendarServiceDates[calendarServiceDates.length - 1]
                            : null;

                        const isBeforeMin =
                            minDate && currentDate.isBefore(dayjs(minDate), "day");
                        const isAfterMax =
                            maxDate && currentDate.isAfter(dayjs(maxDate), "day");

                        return isBeforeMin || isAfterMax;
                    }}
                    headerRender={({value, onChange}) => {
                        const minDate = calendarServiceDates.length
                            ? calendarServiceDates[0]
                            : null;
                        const maxDate = calendarServiceDates.length
                            ? calendarServiceDates[calendarServiceDates.length - 1]
                            : null;

                        const minMoment = minDate ? dayjs(minDate) : null;
                        const maxMoment = maxDate ? dayjs(maxDate) : null;

                        const canNavigatePrev =
                            minMoment && value.isAfter(minMoment, "month");
                        const canNavigateNext =
                            maxMoment && value.isBefore(maxMoment, "month");

                        const start = value.clone().startOf("month");

                        return (
                            <div className="calendar-header">
                                <button
                                    onClick={() => {
                                        if (canNavigatePrev) {
                                            const prevMonth = value.clone().subtract(1, "month");
                                            onChange(prevMonth);
                                        }
                                    }}
                                    disabled={!canNavigatePrev}
                                    style={{
                                        color: canNavigatePrev ? "inherit" : "gray",
                                        cursor: canNavigatePrev ? "pointer" : "not-allowed",
                                    }}
                                >
                                    ←
                                </button>
                                <div>{start.format("MMMM YYYY")}</div>
                                <button
                                    onClick={() => {
                                        if (canNavigateNext) {
                                            const nextMonth = value.clone().add(1, "month");
                                            onChange(nextMonth);
                                        }
                                    }}
                                    disabled={!canNavigateNext}
                                    style={{
                                        color: canNavigateNext ? "inherit" : "gray",
                                        cursor: canNavigateNext ? "pointer" : "not-allowed",
                                    }}
                                >
                                    →
                                </button>
                            </div>
                        );
                    }}
                />
            </Modal>

            <Modal
                title="Trip Details"
                open={isTripDetailsModalVisible}
                onCancel={() => {
                    setIsTripDetailsModalVisible(false);
                    setUpdatedTripData(null);
                    setCurrentTripForUpdate(null);
                }}
                width="92vw"
                footer={null}
            >
                <Table
                    columns={mergedTripDetailsColumns}
                    dataSource={normalizedTripNodesData}
                    rowKey="tripNodeId"
                    loading={tripDetailsLoading}
                    tableLayout="fixed"
                    components={{
                        header: {
                            cell: ResizableTitle,
                        },
                    }}
                    pagination={{
                        pageSize: 10,
                        showSizeChanger: false,
                        showTotal: (total) => `Total ${total} items`,
                    }}
                    scroll={{y: 400}}
                />
            </Modal>
        </>
    );
};

export default TripsTable;
