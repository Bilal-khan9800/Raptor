/**
 * Dynamically generates an SVG icon based on agency and node type (and optionally fillColor).
 * This version creates the SVG in memory rather than importing static SVG assets.
 *
 * @param {string} agencyAccountId - The agency ID (e.g. 'AC', 'AZ', etc.)
 * @param {string} agencyNodeType - The node type (e.g. 'PLATFORM', 'STATION', 'STOP(AGENCY)', 'STOP(AZ3)', 'SYSTEM_NODE')
 * @param {string} [fillColor] - Optional fill color (e.g. "#FF5722"). If not provided, defaults to black.
 * @returns {Promise<HTMLImageElement>} - Promise that resolves to an HTMLImageElement for the icon.
 */
export async function loadAgencyNodeIcon(agencyAccountId, agencyNodeType, fillColor) {
    const color = fillColor || "#000000";

    // Determine the shape based on node type.
    let shape;
    if (agencyNodeType === "SYSTEM_NODE") {
        shape = "diamond";
    } else if (agencyNodeType === "STOP(AZ3)") {
        shape = "square";
    } else if (agencyNodeType === "PLATFORM") {
        shape = "triangle";
    } else if (agencyNodeType === "STATION") {
        shape = "pentagon";
    } else if (agencyNodeType === "STOP(AGENCY)") {
        shape = "circle";
    }

    // Set size to 100 for all except SYSTEM_NODE (diamond) which is reduced to 40
    const size = shape === 'diamond' ? 40 : 100;
    let svgContent = "";

    // Build the SVG markup based on the chosen shape.
    switch (shape) {
        case "circle":
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 3}" fill="${color}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
        case "triangle":
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <polygon points="${size / 2},${size * 0.1} ${size * 0.1},${size * 0.9} ${size * 0.9},${size * 0.9}" fill="${color}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
        case "pentagon":
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <polygon fill="${color}" points="${size / 2},${size / 10} ${size / 10},${size / 3} ${size / 4},${3 * size / 4} ${3 * size / 4},${3 * size / 4} ${9 * size / 10},${size / 3}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
        case "square":
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <rect x="${size * 0.2}" y="${size * 0.2}" width="${size * 0.6}" height="${size * 0.6}" fill="${color}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
        case "diamond":
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <polygon points="${size / 2},${size / 10} ${9 * size / 10},${size / 2} ${size / 2},${9 * size / 10} ${size / 10},${size / 2}" fill="${color}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
        default:
            svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 3}" fill="${color}" stroke="black" stroke-width="2" />
      </svg>`;
            break;
    }

    // Create a data URL from the SVG string.
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgContent)}`;

    // Create and return an HTMLImageElement with the generated SVG.
    const imgSize = shape === 'diamond' ? 13 : 18;
    const img = new Image(imgSize, imgSize);
    return new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = svgDataUrl;
    });
}

