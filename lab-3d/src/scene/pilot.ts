import { Group, Material, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Material slots defined in tools/build_pilot.py. Hair carries its shading as vertex colours. */
export type PilotSlot = 'suit' | 'armour' | 'skin' | 'lips' | 'hair' | 'lash' | 'eye' | 'iris' | 'pupil' | 'glint';

/**
 * Loads the armoured pilot built by tools/build_pilot.py and gives every slot its material.
 * Nodes: body, head, and plate_chest / plate_shoulder / plate_forearm with _L or _R.
 */
export async function loadPilot(materials: Record<PilotSlot, Material>): Promise<Group> {
    const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}pilot.glb`);
    scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const slot = (object.material as Material).name as PilotSlot;
        if (!materials[slot]) throw new Error(`Unknown pilot material: ${slot}`);
        object.material = materials[slot];
    });
    return scene;
}
