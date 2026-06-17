import DashboardIcon from "@assets/icons/dashboard.svg";
import UserIcon from "@assets/icons/user.svg";
import listIcon from "@assets/icons/list.png";
import mapIcon from "@assets/icons/map.png";
import nodesIcon from "@assets/icons/nodes.png";
import routesIcon from "@assets/icons/routes.png";
import agencyIcon from "@assets/icons/agency.png";
import requestIcon from "@assets/icons/request.png";
import BulletinsIcon from "@assets/icons/Bulletins.svg";

const sidebar_menu = [
    {
        id: 1,
        icon: DashboardIcon,
        path: "/platform",
        title: "Platform",
        subItems: [
            {
                id: 33,
                icon: DashboardIcon,
                path: "/databaseControl",
                title: "Configuration/Control",
            },
            {
                id: 34,
                icon: DashboardIcon,
                path: "/databaseSummary",
                title: "Database Summary",
            },
            {
                id: 36,
                icon: DashboardIcon,
                path: "/outOfServiceSummary",
                title: "Service Alerts",
            },
            {
                id: 37,
                icon: DashboardIcon,
                path: "/patronFareCategoryMapping",
                title: "Agency Fare Category Mapping",
            },
        ],
    },
    {
        id: 2,
        icon: UserIcon,
        title: "Accounts",
        subItems: [
            {
                id: 21,
                title: "Users",
                path: "/webusers",
                icon: listIcon,
            },
            {
                id: 22,
                title: "Patron Accounts",
                path: "/patronAccounts",
                icon: listIcon,
            },
            {
                id: 32,
                title: "Agency Accounts",
                path: "/agencyAccount",
                icon: agencyIcon,
            },
            {
                id: 25,
                title: "UserInvitation Management",
                path: "/invitationManagement",
                icon: listIcon,
            },
            {
                id: 38,
                title: "OTP",
                path: "/otp",
                icon: listIcon,
            },
        ],
    },
    {
        id: 9,
        icon: routesIcon,
        title: "Routes",
        subItems: [
            {
                id: 10,
                title: "List",
                path: "/routestable",
                icon: listIcon,
            },
        ],
    },
    {
        id: 33,
        icon: routesIcon,
        title: "Trips",
        subItems: [
            {
                id: 34,
                title: "List",
                path: "/tripsTable",
                icon: listIcon,
            },
            {
                id: 8,
                title: "Search Requests",
                path: "/newrequests",
                icon: requestIcon,
            },
            {
                id: 39,
                title: "Scheduled Rides",
                path: "/scheduledRides",
                icon: listIcon,
            },
        ],
    },
    {
        id: 13,
        icon: nodesIcon,
        title: "Nodes",
        subItems: [
            {
                id: 14,
                title: "Agency Nodes",
                path: "/agencyNodes",
                icon: listIcon,
            },
            {
                id: 31,
                title: "System Nodes",
                path: "/systemNodes",
                icon: listIcon,
            },
            {
                id: 35,
                title: "Node Template",
                path: "/nodeTemplate",
                icon: nodesIcon,
            },
            {
                id: 15,
                title: "Map",
                path: "/nodesMap",
                icon: mapIcon,
            },
        ],
    },
    {
        id: 99,
        icon: BulletinsIcon,
        path: "/documentation",
        title: "Documentation",
    },
];

export default sidebar_menu;
