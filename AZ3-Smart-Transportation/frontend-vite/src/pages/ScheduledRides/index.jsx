import React, {useEffect, useMemo, useState} from "react";
import {Button, Card, Col, Divider, Empty, Modal, Row, Space, Spin, Table, Tag, Typography,} from "antd";
import {
    EyeOutlined,
    FieldTimeOutlined,
    GlobalOutlined,
    ReloadOutlined,
    TeamOutlined,
    UserOutlined,
} from "@ant-design/icons";
import {toast} from "react-toastify";
import DashboardHeader from "../../components/DashboardHeader";
import TripOptionModal from "../../components/RouteOptionModal";
import axios from "../../utils/axios";
import "./styles.css";

const formatDateLabel = (value) => {
    if (!value) return "-";
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
        return new Intl.DateTimeFormat("en-US", {
            weekday: "short",
            year: "numeric",
            month: "short",
            day: "2-digit",
        }).format(parsed);
    }
    return String(value);
};

const formatTimeLabel = (value) => {
    if (!value) return "-";
    const text = String(value);
    if (text.includes("T")) {
        const timePart = text.split("T")[1]?.replace("Z", "") ?? "";
        return timePart.slice(0, 8) || text;
    }
    return text.length >= 8 ? text.slice(0, 8) : text;
};

const formatShortDateTime = (dateValue, timeValue) => {
    const formattedDate = formatDateLabel(dateValue);
    const formattedTime = formatTimeLabel(timeValue);
    return `${formattedDate}${formattedTime !== "-" ? ` ${formattedTime}` : ""}`;
};

const formatNodeWithAddress = (nodeId, address) => {
    const hasNodeId = nodeId !== null && nodeId !== undefined && nodeId !== "";
    const normalizedAddress = address || "-";
    if (hasNodeId) {
        return `${normalizedAddress} (${nodeId})`;
    }
    return normalizedAddress;
};

const ScheduledRides = () => {
    const [rides, setRides] = useState([]);
    const [loading, setLoading] = useState(false);

    const [mapLoadingId, setMapLoadingId] = useState(null);
    const [mapVisible, setMapVisible] = useState(false);
    const [selectedRideDetails, setSelectedRideDetails] = useState(null);

    const [detailsVisible, setDetailsVisible] = useState(false);
    const [detailsRide, setDetailsRide] = useState(null);

    const fetchScheduledRides = async () => {
        setLoading(true);
        try {
            const {data} = await axios.get("/api/tripActivity/trip/scheduled/list");
            setRides(data?.scheduledRides || []);
        } catch (error) {
            toast.error(
                error.response?.data?.message || "Failed to load scheduled rides",
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchScheduledRides();
    }, []);

    const loadRideDetails = async (ride) => {
        if (!ride?.riderTripId) return null;

        setMapLoadingId(ride.riderTripId);
        try {
            const {data} = await axios.get(
                `/api/tripActivity/trip/scheduled/${ride.riderTripId}`,
            );
            if (data?.message) {
                throw new Error(data.message);
            }
            // Attach leg fares to tripOptions if the API returned pFare/sFare/tFare
            const attachLegFares = (d) => {
                if (!d) return d;
                const p = d.pFare ?? d.p_fare ?? 0;
                const s = d.sFare ?? d.s_fare ?? 0;
                const t = d.tFare ?? d.t_fare ?? 0;
                if (d.tripOptions) {
                    d.tripOptions.primary = {
                        ...(d.tripOptions.primary || {}),
                        fare:
                            d.tripOptions.primary?.fare ??
                            d.tripOptions.primary?.calculatedFare ??
                            p,
                    };
                    d.tripOptions.secondary = {
                        ...(d.tripOptions.secondary || {}),
                        fare:
                            d.tripOptions.secondary?.fare ??
                            d.tripOptions.secondary?.calculatedFare ??
                            s,
                    };
                    d.tripOptions.tertiary = {
                        ...(d.tripOptions.tertiary || {}),
                        fare:
                            d.tripOptions.tertiary?.fare ??
                            d.tripOptions.tertiary?.calculatedFare ??
                            t,
                    };
                }
                return d;
            };

            setSelectedRideDetails(attachLegFares(data));
            return data;
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                error.message ||
                "Failed to load ride details",
            );
            return null;
        } finally {
            setMapLoadingId(null);
        }
    };

    const openMap = async (ride) => {
        const details = await loadRideDetails(ride);
        if (details) {
            setMapVisible(true);
        }
    };

    const openDetails = async (ride) => {
        if (!ride?.riderTripId) return;

        try {
            const {data} = await axios.get(
                `/api/tripActivity/trip/scheduled/${ride.riderTripId}`,
            );
            // Ensure leg fares are attached to tripOptions for the details UI
            const ensureLegFares = (d) => {
                if (!d) return d;
                const p = d.pFare ?? d.p_fare ?? 0;
                const s = d.sFare ?? d.s_fare ?? 0;
                const t = d.tFare ?? d.t_fare ?? 0;
                if (d.tripOptions) {
                    d.tripOptions.primary = {
                        ...(d.tripOptions.primary || {}),
                        fare:
                            d.tripOptions.primary?.fare ??
                            d.tripOptions.primary?.calculatedFare ??
                            p,
                    };
                    d.tripOptions.secondary = {
                        ...(d.tripOptions.secondary || {}),
                        fare:
                            d.tripOptions.secondary?.fare ??
                            d.tripOptions.secondary?.calculatedFare ??
                            s,
                    };
                    d.tripOptions.tertiary = {
                        ...(d.tripOptions.tertiary || {}),
                        fare:
                            d.tripOptions.tertiary?.fare ??
                            d.tripOptions.tertiary?.calculatedFare ??
                            t,
                    };
                }
                return d;
            };

            setDetailsRide(ensureLegFares(data) || ride);
        } catch (_error) {
            setDetailsRide(ride);
            toast.error("Failed to load latest ride details");
        } finally {
            setDetailsVisible(true);
        }
    };

    const sortedRides = useMemo(() => {
        return [...rides].sort((left, right) => {
            const leftDate = new Date(left.departureDate || 0).getTime();
            const rightDate = new Date(right.departureDate || 0).getTime();
            if (
                Number.isFinite(leftDate) &&
                Number.isFinite(rightDate) &&
                leftDate !== rightDate
            ) {
                return leftDate - rightDate;
            }
            return Number(left.riderTripId || 0) - Number(right.riderTripId || 0);
        });
    }, [rides]);

    const mapTripOption = selectedRideDetails?.tripOptions || null;
    const mapRequestData = useMemo(() => {
        if (!selectedRideDetails) return null;

        const rawSearchBasis = selectedRideDetails?.searchBasis;
        const numericSearchBasis = Number(rawSearchBasis);
        const isAddressSearch =
            rawSearchBasis === "Address" ||
            rawSearchBasis === 0 ||
            (!Number.isNaN(numericSearchBasis) && numericSearchBasis === 0);

        return {
            queryParams: {
                searchBasis: isAddressSearch ? "Address" : "AgencyNode",
            },
            riderOriginNode: selectedRideDetails.riderOriginNode ?? null,
            riderDestinationNode: selectedRideDetails.riderDestinationNode ?? null,
            riderOriginAddress: selectedRideDetails.originAddress ?? "",
            riderDestinationAddress: selectedRideDetails.destinationAddress ?? "",
        };
    }, [selectedRideDetails]);

    const detailsRows = useMemo(() => {
        return (detailsRide?.tripPassengers || []).map((node) => ({
            key: node.tripPassengerId,
            rank: node.tripRank,
            routeId: node.routeId || "-",
            az3NodeId: node.az3NodeId || "-",
            nodeName: node.nodeName || "-",
            departureTime: formatTimeLabel(node.departureTime),
            arrivalTime: formatTimeLabel(node.arrivalTime),
            latitude: node.latitude != null ? Number(node.latitude).toFixed(6) : "-",
            longitude:
                node.longitude != null ? Number(node.longitude).toFixed(6) : "-",
        }));
    }, [detailsRide]);

    const detailColumns = [
        {title: "Rank", dataIndex: "rank", key: "rank", width: 80},
        {title: "Route", dataIndex: "routeId", key: "routeId", width: 130},
        {
            title: "AZ3 Node ID",
            dataIndex: "az3NodeId",
            key: "az3NodeId",
            width: 120,
        },
        {title: "Node", dataIndex: "nodeName", key: "nodeName"},
        {
            title: "Departure",
            dataIndex: "departureTime",
            key: "departureTime",
            width: 110,
        },
        {
            title: "Arrival",
            dataIndex: "arrivalTime",
            key: "arrivalTime",
            width: 110,
        },
        {title: "Latitude", dataIndex: "latitude", key: "latitude", width: 130},
        {
            title: "Longitude",
            dataIndex: "longitude",
            key: "longitude",
            width: 130,
        },
    ];

    const renderRideCard = (ride) => {
        const passengerRows = ride.tripPassengers || [];
        const originNodeName = passengerRows[0]?.nodeName || "-";
        const destinationNodeName =
            passengerRows[passengerRows.length - 1]?.nodeName || "-";
        const searchBasisLabel = ride.searchBasis || "-";

        return (
            <Card key={ride.riderTripId} className="scheduled-ride-card" bordered>
                <div className="scheduled-ride-card__header">
                    <div>
                        <div className="scheduled-ride-card__eyebrow">Scheduled Ride</div>
                        <Typography.Title level={4} className="scheduled-ride-card__title">
                            Rider Trip #{ride.riderTripId}
                        </Typography.Title>
                    </div>
                    <Tag color="processing" className="scheduled-ride-card__status">
                        Scheduled
                    </Tag>
                </div>

                <div className="scheduled-ride-card__summary-grid">
                    <div className="scheduled-ride-card__summary-item">
            <span className="scheduled-ride-card__summary-label">
              <UserOutlined/> Booked By
            </span>
                        <span className="scheduled-ride-card__summary-value">
              {ride.patronName || "Unknown Patron"}
            </span>
                    </div>
                    <div className="scheduled-ride-card__summary-item">
            <span className="scheduled-ride-card__summary-label">
              <FieldTimeOutlined/> Departure
            </span>
                        <span className="scheduled-ride-card__summary-value">
              {formatShortDateTime(ride.departureDate, ride.departureTime)}
            </span>
                    </div>
                    <div className="scheduled-ride-card__summary-item">
            <span className="scheduled-ride-card__summary-label">
              <FieldTimeOutlined/> Arrival
            </span>
                        <span className="scheduled-ride-card__summary-value">
              {formatTimeLabel(ride.arrivalTime)}
            </span>
                    </div>
                    <div className="scheduled-ride-card__summary-item">
            <span className="scheduled-ride-card__summary-label">
              <TeamOutlined/> Passenger Nodes
            </span>
                        <span className="scheduled-ride-card__summary-value">
              {ride.tripPassengerCount ?? passengerRows.length}
            </span>
                    </div>
                    <div className="scheduled-ride-card__summary-item">
            <span className="scheduled-ride-card__summary-label">
              Search Basis
            </span>
                        <span className="scheduled-ride-card__summary-value">
              {searchBasisLabel}
            </span>
                    </div>
                    <div className="scheduled-ride-card__summary-item">
                        <span className="scheduled-ride-card__summary-label">Fare</span>
                        <span className="scheduled-ride-card__summary-value">
              {typeof ride.fare !== "undefined"
                  ? `$${Number(ride.fare || 0).toFixed(2)}`
                  : "-"}
            </span>
                        <span className="scheduled-ride-card__summary-subvalue">
              {`P: $${Number(ride.pFare || ride.p_fare || 0).toFixed(2)} • S: $${Number(ride.sFare || ride.s_fare || 0).toFixed(2)} • T: $${Number(ride.tFare || ride.t_fare || 0).toFixed(2)}`}
            </span>
                    </div>
                </div>

                <div className="scheduled-ride-card__route-strip">
                    <div>
                        <span className="scheduled-ride-card__route-label">Origin</span>
                        <span className="scheduled-ride-card__route-value">
              {formatNodeWithAddress(ride.riderOriginNode, ride.originAddress)}
            </span>
                        <span className="scheduled-ride-card__route-subvalue">
              {originNodeName}
            </span>
                    </div>
                    <div>
            <span className="scheduled-ride-card__route-label">
              Destination
            </span>
                        <span className="scheduled-ride-card__route-value">
              {formatNodeWithAddress(
                  ride.riderDestinationNode,
                  ride.destinationAddress,
              )}
            </span>
                        <span className="scheduled-ride-card__route-subvalue">
              {destinationNodeName}
            </span>
                    </div>
                </div>

                <Divider className="scheduled-ride-card__divider"/>

                <div className="scheduled-ride-card__actions">
                    <Space>
                        <Button icon={<EyeOutlined/>} onClick={() => openDetails(ride)}>
                            Details
                        </Button>
                        <Button
                            type="primary"
                            icon={<GlobalOutlined/>}
                            loading={mapLoadingId === ride.riderTripId}
                            onClick={() => openMap(ride)}
                        >
                            Display on Map
                        </Button>
                    </Space>
                </div>
            </Card>
        );
    };

    return (
        <div className="dashboard-content">
            <DashboardHeader
                btnText="Refresh"
                pageTitle="Scheduled Rides"
                headerButtons={
                    <Button icon={<ReloadOutlined/>} onClick={fetchScheduledRides}>
                        Reload List
                    </Button>
                }
            />

            <Spin spinning={loading} size="large" tip="Loading scheduled rides...">
                <div className="dashboard-content-container scheduled-rides-page">
                    {sortedRides.length === 0 ? (
                        <Empty description="No scheduled rides found"/>
                    ) : (
                        <Row gutter={[20, 20]}>
                            {sortedRides.map((ride) => (
                                <Col key={ride.riderTripId} xs={24} xl={12} xxl={8}>
                                    {renderRideCard(ride)}
                                </Col>
                            ))}
                        </Row>
                    )}
                </div>
            </Spin>

            <Modal
                title={`Ride Details #${detailsRide?.riderTripId || ""}`}
                open={detailsVisible}
                onCancel={() => setDetailsVisible(false)}
                footer={null}
                width={1100}
                className="scheduled-ride-details-modal"
                styles={{body: {paddingTop: 8}}}
            >
                <div className="scheduled-ride-details-modal__summary">
                    <div className="scheduled-ride-details-modal__tile">
            <span className="scheduled-ride-details-modal__label">
              Booked By
            </span>
                        <span className="scheduled-ride-details-modal__value">
              {detailsRide?.patronName || "Unknown Patron"}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
            <span className="scheduled-ride-details-modal__label">
              Departure
            </span>
                        <span className="scheduled-ride-details-modal__value">
              {formatShortDateTime(
                  detailsRide?.departureDate,
                  detailsRide?.departureTime,
              )}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
                        <span className="scheduled-ride-details-modal__label">Origin</span>
                        <span className="scheduled-ride-details-modal__value">
              {detailsRide?.originAddress || "-"}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
            <span className="scheduled-ride-details-modal__label">
              Destination
            </span>
                        <span className="scheduled-ride-details-modal__value">
              {detailsRide?.destinationAddress || "-"}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
                        <span className="scheduled-ride-details-modal__label">Fare</span>
                        <span className="scheduled-ride-details-modal__value">
              {typeof detailsRide?.fare !== "undefined"
                  ? `$${Number(detailsRide?.fare || 0).toFixed(2)}`
                  : "-"}
            </span>
                        <span className="scheduled-ride-details-modal__subvalue">
              {`P: $${Number(detailsRide?.pFare || detailsRide?.p_fare || 0).toFixed(2)} • S: $${Number(detailsRide?.sFare || detailsRide?.s_fare || 0).toFixed(2)} • T: $${Number(detailsRide?.tFare || detailsRide?.t_fare || 0).toFixed(2)}`}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
            <span className="scheduled-ride-details-modal__label">
              Walk Duration (minutes)
            </span>
                        <span className="scheduled-ride-details-modal__value">
              Pre-Transit:{" "}
                            {(detailsRide?.walkDurationData?.preTransit ?? 0).toFixed(2)} •
              Transfer 1:{" "}
                            {(detailsRide?.walkDurationData?.transfer1 ?? 0).toFixed(2)} •
              Transfer 2:{" "}
                            {(detailsRide?.walkDurationData?.transfer2 ?? 0).toFixed(2)} •
              Post-Transit:{" "}
                            {(detailsRide?.walkDurationData?.postTransit ?? 0).toFixed(2)}
            </span>
                    </div>
                    <div className="scheduled-ride-details-modal__tile">
            <span className="scheduled-ride-details-modal__label">
              Walk Distance (km)
            </span>
                        <span className="scheduled-ride-details-modal__value">
              Pre-Transit:{" "}
                            {(detailsRide?.walkDistanceData?.preTransit ?? 0).toFixed(2)} •
              Transfer 1:{" "}
                            {(detailsRide?.walkDistanceData?.transfer1 ?? 0).toFixed(2)} •
              Transfer 2:{" "}
                            {(detailsRide?.walkDistanceData?.transfer2 ?? 0).toFixed(2)} •
              Post-Transit:{" "}
                            {(detailsRide?.walkDistanceData?.postTransit ?? 0).toFixed(2)}
            </span>
                    </div>
                </div>

                <Table
                    className="scheduled-ride-details-modal__table"
                    dataSource={detailsRows}
                    columns={detailColumns}
                    pagination={false}
                    scroll={{x: 980, y: 420}}
                    size="middle"
                />
            </Modal>

            {mapVisible && mapTripOption && mapRequestData && (
                <TripOptionModal
                    visible={mapVisible}
                    onCancel={() => setMapVisible(false)}
                    tripOption={mapTripOption}
                    requestData={mapRequestData}
                    showNodeSelectionMarkers={false}
                    showCompleteDriverTripsToggle={false}
                />
            )}
        </div>
    );
};

export default ScheduledRides;
